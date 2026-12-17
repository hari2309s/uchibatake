import { isRow, mergeRows, shared, SHARED_TABLES, type SharedTable } from "@uchibatake/core/merge";
import { isRowOf } from "@uchibatake/core/row-shape";
import { isGoneItem, type GoneItem } from "@uchibatake/core/compact";
import { applyGone, dropNotes, goneFor, goneItems } from "../data/compact";
import { haves, toSend, type Have } from "@uchibatake/core/sync-plan";
import { photoMime } from "@uchibatake/core/field-file";
import type { Photo, Row, Settings } from "@uchibatake/core/types";
import { photoMeta } from "../photos";
import { getMeta, rowTable as table, type FieldDB } from "../data/db";
import { isEmptyField } from "../field-import";
import { SETTINGS_KEY } from "@/sw/shared";
import { checkProof, newNonce, prove, type Side } from "./keys";
import { packNote, unpackNote } from "./note";
import { LAST_FAMILY_SYNC, PAIRING_KEY, PENDING_KEY, type Pairing } from "./pairing";

/*
 * Live sync between two family phones at home (ADR-0003). WebRTC, phone to phone on the home
 * Wi-Fi, with no server: no STUN or TURN, so the connection never leaves the house. The
 * connection notes go by QR code (or copy and paste). Once the channel opens, each phone proves
 * it holds the household key (a proof names its side, so it can't be bounced back), they say
 * what they have, and each sends only what the other lacks or has older
 * (@uchibatake/core/sync-plan). Everything received is merged in one go (@uchibatake/core/merge),
 * newest wins. Photos the other lacks come too, if asked.
 *
 * A phone joining the family (its own field still empty) sends nothing, and its field is
 * replaced by the family's only once the family's has arrived, in the same transaction:
 * a failed connection changes nothing on it.
 */

export type Stage = "waiting" | "connecting" | "checking" | "sharing" | "done" | "failed";
export type SyncProblem = "no-connection" | "not-family" | "other-field" | "broken" | "has-field";
export interface Progress {
  stage: Stage;
  problem?: SyncProblem;
  /** Rows sent to the other phone, and new or newer rows taken from it. */
  sent: number;
  got: number;
  photos: number;
  peer?: string;
}

const GATHER_MS = 3000;
/** The phone that scanned the reply: how long to find the other. */
const CONNECT_MS = 25_000;
/** The phone showing its reply: how long it waits for the first phone to scan it. */
const WAIT_REPLY_MS = 5 * 60_000;
const CHUNK_BYTES = 48_000;

type Msg =
  | { t: "hello"; field: string; nonce: string; name: string }
  | { t: "proof"; proof: string }
  /** What this phone has, a table at a time and in pieces (a big field doesn't fit one message). */
  | { t: "have"; table: SharedTable; haves: Have[] }
  /** The end of it: its photos, whether it wants the other's, and (from a phone with the field) its settings. */
  | { t: "have-end"; photos: string[]; wantPhotos: boolean; settings?: Partial<Settings> }
  /** Rows as the family sees them; checked on arrival (isRow), as anything from another phone is. */
  | { t: "rows"; table: SharedTable; rows: unknown[] }
  /** Rows this phone deleted long ago (gone notes, core/compact.ts) that the other phone still has older. */
  | { t: "gone"; table: SharedTable; items: unknown[] }
  | { t: "photo"; row: Omit<Photo, "blob">; size: number }
  | { t: "sent" }
  | { t: "done" }
  | { t: "bye"; why: SyncProblem };


export class FamilySync {
  private pc = new RTCPeerConnection({ iceServers: [] });
  private dc: RTCDataChannel | null = null;
  private side: Side = "offer";
  private nonce = newNonce();
  private trusted = false;
  private peerHaves = new Map<SharedTable, Have[]>();
  private peerHave: Extract<Msg, { t: "have-end" }> | null = null;
  private sentAll = false;
  private peerSent = false;
  private applying = false;
  private applied = false;
  private peerDone = false;
  private over = false;
  private incoming = new Map<SharedTable, Row[]>();
  private goneIn = new Map<SharedTable, GoneItem[]>();
  /** Photos coming in; `keep` false for one that isn't this field's image (its bytes still arrive, and are dropped). */
  private photosIn: { row: Omit<Photo, "blob">; size: number; parts: Uint8Array[]; got: number; keep: boolean }[] = [];
  private progress: Progress = { stage: "waiting", sent: 0, got: 0, photos: 0 };
  private timer: ReturnType<typeof setTimeout> | null = null;
  private queue: Promise<void> = Promise.resolve();

  /**
   * `pairing`: the field and key this sync is for (kept on this phone, or just read from a code).
   * `join`: this phone's field is empty and is to become the family's (it sends nothing of its own).
   */
  constructor(
    private readonly db: FieldDB,
    private readonly pairing: Pairing,
    private readonly opts: { photos: boolean; name: string; join: boolean },
    private readonly onProgress: (p: Progress) => void
  ) {
    this.pc.onconnectionstatechange = () => {
      // The phone showing its reply may see failed checks before the first phone has scanned it: it keeps waiting.
      if (this.pc.connectionState === "failed" && this.side === "offer") this.fail("no-connection");
    };
  }

  private set(p: Partial<Progress>) {
    this.progress = { ...this.progress, ...p };
    this.onProgress(this.progress);
  }

  private fail(problem: SyncProblem) {
    if (this.over) return;
    this.over = true;
    this.set({ stage: "failed", problem });
    this.close();
  }

  close() {
    if (this.timer) clearTimeout(this.timer);
    try {
      this.dc?.close();
      this.pc.close();
    } catch {
      // Already closed.
    }
  }

  /** Waits for this phone's connection note to hold all its home-network addresses. */
  private async gathered(): Promise<string> {
    if (this.pc.iceGatheringState !== "complete")
      await new Promise<void>((resolve) => {
        const t = setTimeout(resolve, GATHER_MS);
        this.pc.addEventListener("icegatheringstatechange", () => {
          if (this.pc.iceGatheringState === "complete") {
            clearTimeout(t);
            resolve();
          }
        });
      });
    return packNote(this.pc.localDescription!.toJSON());
  }

  private watch(ms: number) {
    this.set({ stage: "connecting" });
    this.timer = setTimeout(() => this.progress.stage === "connecting" && this.fail("no-connection"), ms);
  }

  /** The first phone: its connection note, for its code. */
  async offer(): Promise<string> {
    this.side = "offer";
    this.use(this.pc.createDataChannel("field", { ordered: true }));
    await this.pc.setLocalDescription(await this.pc.createOffer());
    return this.gathered();
  }

  /** The other phone: given the first phone's note, its reply note (null if the note isn't one). */
  async answer(note: string): Promise<string | null> {
    this.side = "answer";
    const offer = await unpackNote(note);
    if (!offer || offer.type !== "offer") return null;
    this.pc.ondatachannel = (e) => this.use(e.channel);
    await this.pc.setRemoteDescription(offer);
    await this.pc.setLocalDescription(await this.pc.createAnswer());
    const reply = await this.gathered();
    this.watch(WAIT_REPLY_MS);
    return reply;
  }

  /** The first phone again: the other's reply note. */
  async accept(note: string): Promise<boolean> {
    const answer = await unpackNote(note);
    if (!answer || answer.type !== "answer") return false;
    this.watch(CONNECT_MS);
    await this.pc.setRemoteDescription(answer);
    return true;
  }

  private use(dc: RTCDataChannel) {
    this.dc = dc;
    dc.binaryType = "arraybuffer";
    dc.bufferedAmountLowThreshold = 1_000_000;
    dc.onopen = () => {
      if (this.timer) clearTimeout(this.timer);
      this.set({ stage: "checking" });
      this.send({ t: "hello", field: this.pairing.field, nonce: this.nonce, name: this.opts.name });
    };
    dc.onclose = () => !(this.applied && this.peerDone) && this.fail("broken");
    // One message at a time, in order: a proof is checked (async) before what follows it is read.
    dc.onmessage = (e) => {
      this.queue = this.queue.then(() => this.receive(e.data)).catch(() => this.fail("broken"));
    };
  }

  private send(m: Msg) {
    if (this.dc?.readyState === "open") this.dc.send(JSON.stringify(m));
  }

  /** Waits while a lot is still on its way (so big sends don't overflow the channel). */
  private async drain() {
    const dc = this.dc!;
    if (dc.bufferedAmount <= 4_000_000) return;
    await new Promise<void>((resolve) => dc.addEventListener("bufferedamountlow", () => resolve(), { once: true }));
  }

  private async receive(data: string | ArrayBuffer) {
    if (this.over) return;
    if (typeof data !== "string") {
      const p = this.photosIn.at(-1);
      if (!p) return;
      p.parts.push(new Uint8Array(data));
      p.got += data.byteLength;
      return;
    }
    let m: Msg;
    try {
      m = JSON.parse(data) as Msg;
    } catch {
      // Not a message this app sends: the connection isn't one to trust.
      return this.fail(this.trusted ? "broken" : "not-family");
    }
    if (!m || typeof m !== "object" || typeof (m as { t?: unknown }).t !== "string") return this.fail(this.trusted ? "broken" : "not-family");
    if (m.t === "bye") return this.fail(m.why);
    if (m.t === "hello") {
      if (m.field !== this.pairing.field) {
        this.send({ t: "bye", why: "other-field" });
        return this.fail("other-field");
      }
      // Our own challenge sent back: someone fishing for a proof to return as theirs.
      if (m.nonce === this.nonce) return this.fail("not-family");
      this.set({ peer: m.name });
      this.send({ t: "proof", proof: await prove(this.pairing.key, this.pairing.field, m.nonce, this.side) });
      return;
    }
    if (m.t === "proof") {
      const theirs: Side = this.side === "offer" ? "answer" : "offer";
      if (!(await checkProof(this.pairing.key, this.pairing.field, this.nonce, m.proof, theirs))) {
        this.send({ t: "bye", why: "not-family" });
        return this.fail("not-family");
      }
      this.trusted = true;
      this.set({ stage: "sharing" });
      await this.sendHave();
      return this.maybeSend();
    }
    // Nothing moves before the other phone has proved it's family.
    if (!this.trusted) return this.fail("not-family");
    if (m.t === "have") {
      if (!(SHARED_TABLES as readonly string[]).includes(m.table)) return;
      // Appended in place: a big field comes in many pieces (copying the list each time would slow to a crawl).
      const haves = this.peerHaves.get(m.table) ?? [];
      for (const h of Array.isArray(m.haves) ? m.haves : []) haves.push(h);
      this.peerHaves.set(m.table, haves);
      return;
    }
    if (m.t === "have-end") {
      this.peerHave = m;
      return this.maybeSend();
    }
    if (m.t === "rows") {
      if (!(SHARED_TABLES as readonly string[]).includes(m.table) || !Array.isArray(m.rows)) return;
      // Only rows of this family's field, each as this build knows its table (a newer phone's new kinds wait for an update).
      const rows = m.rows.filter((r): r is Row => isRowOf(m.table, r) && r.household_id === this.pairing.field);
      const list = this.incoming.get(m.table) ?? [];
      for (const r of rows) list.push(r);
      this.incoming.set(m.table, list);
      return;
    }
    if (m.t === "gone") {
      if (!(SHARED_TABLES as readonly string[]).includes(m.table) || !Array.isArray(m.items)) return;
      const list = this.goneIn.get(m.table) ?? [];
      for (const g of m.items) if (isGoneItem(g)) list.push(g);
      this.goneIn.set(m.table, list);
      return;
    }
    if (m.t === "photo") {
      const mime = photoMime(m.row?.mime);
      const keep = isRow(m.row) && m.row.household_id === this.pairing.field && !!mime;
      this.photosIn.push({ row: { ...m.row, mime: mime ?? "image/jpeg" }, size: Number(m.size) || 0, parts: [], got: 0, keep });
      return;
    }
    if (m.t === "sent") {
      this.peerSent = true;
      return this.maybeApply();
    }
    if (m.t === "done") {
      this.peerDone = true;
      return this.maybeHangUp();
    }
  }

  /** What this phone has, in pieces (a joining phone: nothing, so it gets the whole field). */
  private async sendHave() {
    if (!this.opts.join)
      for (const t of SHARED_TABLES) {
        // Gone notes count as having the row (as deleted), so the other phone doesn't send its older copy.
        const all = [...haves(t, await table(this.db, t).toArray()), ...(await goneItems(this.db, t)).map(([id, at]) => [id, at, "gone"] as Have)];
        for (let i = 0; i < all.length; i += 1000) {
          this.send({ t: "have", table: t, haves: all.slice(i, i + 1000) });
          await this.drain();
        }
      }
    const photos = this.opts.join ? [] : (await this.db.photos.toArray()).filter((p) => !p.deleted_at).map((p) => p.id);
    const settings = this.opts.join ? undefined : await getMeta<Partial<Settings>>(this.db, SETTINGS_KEY);
    this.send({ t: "have-end", photos, wantPhotos: this.opts.photos, settings });
  }

  private sending = false;
  private async maybeSend() {
    if (!this.trusted || !this.peerHave || this.sending || this.sentAll) return;
    this.sending = true;
    // A joining phone's own (empty) field isn't the family's: it sends nothing.
    if (!this.opts.join) {
      for (const t of SHARED_TABLES) {
        // Never this phone's own fields (the street address): only the row as the family sees it.
        const rows = toSend(t, await table(this.db, t).toArray(), this.peerHaves.get(t) ?? []).map((r) => shared(t, r));
        let chunk: unknown[] = [];
        let size = 0;
        for (const r of rows) {
          const s = JSON.stringify(r).length;
          if (chunk.length && size + s > CHUNK_BYTES) {
            this.send({ t: "rows", table: t, rows: chunk });
            await this.drain();
            chunk = [];
            size = 0;
          }
          chunk.push(r);
          size += s;
        }
        if (chunk.length) this.send({ t: "rows", table: t, rows: chunk });
        this.set({ sent: this.progress.sent + rows.length });
        // Deleted here long ago, and still there (older) on the other phone: say so, so it goes there too.
        const theirs = new Map((this.peerHaves.get(t) ?? []).map((h) => [h[0], h[1]]));
        const gone = (await goneItems(this.db, t)).filter(([id, at]) => (theirs.get(id) ?? Infinity) < at);
        for (let i = 0; i < gone.length; i += 1000) {
          this.send({ t: "gone", table: t, items: gone.slice(i, i + 1000) });
          await this.drain();
        }
      }
      // Photos go when both phones want them.
      if (this.opts.photos && this.peerHave.wantPhotos) {
        const theirs = new Set(this.peerHave.photos);
        for (const p of await this.db.photos.toArray()) {
          if (p.deleted_at || theirs.has(p.id)) continue;
          const bytes = new Uint8Array(await p.blob.arrayBuffer());
          this.send({ t: "photo", row: photoMeta(p), size: bytes.length });
          for (let i = 0; i < bytes.length; i += CHUNK_BYTES) {
            this.dc!.send(bytes.slice(i, i + CHUNK_BYTES));
            await this.drain();
          }
        }
      }
    }
    this.send({ t: "sent" });
    this.sentAll = true;
    this.sending = false;
    await this.maybeApply();
  }

  /** Once both phones have sent everything: merge what came in, in one go. */
  private async maybeApply() {
    if (!this.sentAll || !this.peerSent || this.applying || this.over) return;
    this.applying = true;
    let got = 0;
    let photos = 0;
    try {
      await this.db.transaction("rw", [...SHARED_TABLES.map((t) => table(this.db, t)), this.db.photos, this.db.meta, this.db.gone], async () => {
        // Joining: this phone's empty field makes way for the family's (leftovers of its own go too),
        // with the family's settings. Still empty? Checked again here: never a field someone has started since.
        if (this.opts.join) {
          if (!(await isEmptyField(this.db))) throw new Error("has-field");
          for (const t of SHARED_TABLES) await table(this.db, t).clear();
          await this.db.photos.clear();
          await this.db.gone.clear();
          if (this.peerHave?.settings) await this.db.meta.put({ key: SETTINGS_KEY, value: this.peerHave.settings });
        }
        for (const [t, rows] of this.incoming) {
          const ids = rows.map((r) => r.id);
          const locals = await table(this.db, t).bulkGet(ids);
          const r = mergeRows(t, locals, rows, { dirty: 1, now: Date.now(), gone: await goneFor(this.db, t, ids) });
          if (r.put.length) await table(this.db, t).bulkPut(r.put);
          await dropNotes(this.db, t, r.put);
          got += r.taken;
        }
        for (const [t, items] of this.goneIn) got += await applyGone(this.db, t, items);
        for (const p of this.photosIn) {
          if (!p.keep || p.got !== p.size || (await this.db.photos.get(p.row.id))) continue;
          // Only the row's own fields: a thumbnail is this phone's to make.
          await this.db.photos.put({ ...photoMeta(p.row as Photo), blob: new Blob(p.parts as BlobPart[], { type: p.row.mime }), dirty: 0 });
          photos++;
        }
        // The pairing is this phone's (or its key refreshed) only now, with the field it belongs to.
        await this.db.meta.put({ key: PAIRING_KEY, value: { field: this.pairing.field, key: this.pairing.key } });
        await this.db.meta.delete(PENDING_KEY);
        await this.db.meta.put({ key: LAST_FAMILY_SYNC, value: Date.now() });
      });
    } catch (e) {
      this.applying = false;
      return this.fail((e as Error).message === "has-field" ? "has-field" : "broken");
    }
    this.applied = true;
    this.set({ stage: "done", got, photos });
    // Tell the other phone everything arrived and is kept; hang up once both have said so.
    this.send({ t: "done" });
    await this.maybeHangUp();
  }

  private async maybeHangUp() {
    if (!this.applied || !this.peerDone || this.over) return;
    this.over = true;
    // Nothing still on its way out, then close.
    const dc = this.dc;
    if (dc && dc.bufferedAmount > 0) await new Promise<void>((resolve) => {
      dc.bufferedAmountLowThreshold = 0;
      dc.addEventListener("bufferedamountlow", () => resolve(), { once: true });
      setTimeout(resolve, 10_000);
    });
    this.close();
  }
}
