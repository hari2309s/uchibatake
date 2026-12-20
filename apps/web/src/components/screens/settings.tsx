"use client";

import { PageLoader } from "@/components/ui/page-loader";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BackBar } from "@/components/ui/bars";
import { Button } from "@/components/ui/button";
import { Segmented, Switch } from "@/components/ui/choice";
import { Hitokoto } from "@/components/ui/notes";
import { PermissionPage } from "@/components/ui/permission";
import { Sheet } from "@/components/ui/sheet";
import { signOutHere } from "@/lib/auth";
import { forgetFieldDB } from "@/lib/data/db";
import { useHousehold, useListItems, useSettings, useMeta, useOwnKey } from "@/lib/data/hooks";
import { removeItem } from "@/lib/data/list";
import { useData } from "@/lib/data/provider";
import { setSettings } from "@/lib/data/repo";
import { deleteGuestField, endSession, forgetRememberedAccount } from "@/lib/data/session";
import type { Settings as S } from "@uchibatake/core/types";
import { exportField } from "@/lib/export";
import { download } from "@/lib/download";
import { notesAllowed } from "@/lib/notify";
import { isoDate } from "@uchibatake/core/dates";
import { deleteAccountEverywhere } from "@/lib/data/sharing";
import { RemoteError, SHARING_KEY } from "@/lib/data/share";
import { AUTH_CONFIGURED } from "@/lib/supabase";
import { SharingSection } from "./sharing-section";
import { PUSH_ON_KEY } from "@/lib/push";
import { ANALYTICS_ON, setConsent, track } from "@/lib/analytics";
import { useConsent } from "@/lib/use-analytics";
import { useOfflineMode } from "@/lib/offline-mode";
import { LICENCE_ON, usePlan } from "@/lib/licence";
import { whyNot } from "@uchibatake/plans";
import { importField, type ImportProblem } from "@/lib/field-import";
import { FamilySection } from "@/components/family/family-section";
import { StatusNote } from "@/components/ui/status-note";
import { NOTHING_CHANGED, isOffline } from "@/lib/calm-words";
import { WEEKDAYS } from "@uchibatake/core/words";
import { useKept } from "@/lib/keep";

const head = "px-8 pt-7 text-[15px] font-normal uppercase tracking-[.16em] text-ink-soft";

function Row({ label, children, i }: { label: string; children: React.ReactNode; i: number }) {
  return (
    <div className="rise flex min-h-14 items-center justify-between gap-3 border-b border-rule" style={{ "--i": i } as React.CSSProperties}>
      <span className="text-[17px]">{label}</span>
      {children}
    </div>
  );
}

/** A switch row with a quieter line under its label (K09). */
function KitchenRow({ label, hint, children, i }: { label: string; hint: string; children: React.ReactNode; i: number }) {
  return (
    <div className="rise flex min-h-14 items-center justify-between gap-3 border-b border-rule py-2.5" style={{ "--i": i } as React.CSSProperties}>
      <span>
        <span className="block text-[17px]">{label}</span>
        <span className="block text-[15px] leading-normal text-ink-soft">{hint}</span>
      </span>
      {children}
    </div>
  );
}

/** M17 Settings and M17b Delete. */
/** "Import a field", when it can't: each in words. */
const IMPORT_WORDS: Record<ImportProblem, string> = {
  "not-a-field": "That isn't a field from Uchibatake. Choose the ZIP that Export my field made.",
  newer: "That field comes from a newer Uchibatake. Update the app, then try again.",
  "different-field": "That's a different field, and this phone already has one. Two fields are never mixed: to bring it here, delete this field first (below), then import it.",
  "sharing-on": "This field is shared through your account. Stop sharing on this phone first, then import.",
};

export function SettingsView() {
  const { db, session } = useData();
  const router = useRouter();
  const household = useHousehold();
  const settings = useSettings();
  const consent = useConsent();
  const pushClaim = useMeta<string | null>(PUSH_ON_KEY);
  const [asking, setAsking] = useState<null | (() => void)>(null);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [importNote, setImportNote] = useState<string | null>(null);
  const offline = useOfflineMode();
  const ownKey = useOwnKey();
  const plan = usePlan();
  const kept = useKept();
  // K04's "Not for us" crops, family-wide (empty on a phone without the family's key: it can't read them).
  const notForUs = (useListItems() ?? []).filter((i) => i.kind === "not-for-us" && i.cleared_at === null);
  // The note about the browser clearing the field is for a field on this phone alone, not one shared to the family.
  const sharing = useMeta<unknown>(SHARING_KEY);
  const shared = sharing === undefined ? undefined : !!sharing;
  if (!settings || !household) return <PageLoader />;
  const set = (p: Partial<S>) => void setSettings(db, p);
  // A note only counts as on when the phone allows notes: otherwise the switch shows off, and turning it on asks.
  const allowed = notesAllowed();
  const pushOn = session.kind === "account" && typeof pushClaim === "string" && pushClaim.startsWith(`${session.id}|`);
  const doImport = async (file: File | undefined) => {
    if (!file || busy) return;
    setBusy(true);
    setImportNote(null);
    try {
      const r = await importField(db, file);
      if (r.ok && r.kind === "adopted") {
        setImportNote("The field is on this phone now. Opening it…");
        // The app opens the field it now holds.
        setTimeout(() => location.replace("/"), 900);
        return;
      }
      setImportNote(r.ok ? (r.changes || r.photos ? `${r.changes} ${r.changes === 1 ? "change" : "changes"}${r.photos ? ` and ${r.photos} ${r.photos === 1 ? "photo" : "photos"}` : ""} came in.` : "Nothing new in that file.") : IMPORT_WORDS[r.problem]);
    } catch {
      setImportNote(NOTHING_CHANGED);
    } finally {
      setBusy(false);
    }
  };
  const doExport = async () => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      download(await exportField(db), `uchibatake-field-${isoDate()}.zip`);
      track("field_exported");
    } catch {
      setNote("The export didn't work just now. Nothing has changed; try again.");
    } finally {
      setBusy(false);
    }
  };

  // Turning notes on asks first (M05), then the phone's own prompt.
  const withNotes = (then: () => void) => {
    if (notesAllowed()) return then();
    if (typeof Notification === "undefined") return setNote("This browser can't send notes. Everything still shows in the app.");
    setAsking(() => then);
  };

  if (asking)
    return (
      <PermissionPage
        kind="notifications"
        onNotNow={() => setAsking(null)}
        onAllow={async () => {
          const go = asking;
          setAsking(null);
          if ((await Notification.requestPermission()) === "granted") go();
          else setNote("Notes weren't allowed. You can change that in your phone's settings.");
        }}
      />
    );

  const signedIn = session.kind === "account" ? `${session.provider === "google" ? "Google" : "Email"} · ${session.name ?? session.email}` : session.kind === "demo" ? "The demo" : "This phone only";

  return (
    <div className="pb-10">
      <BackBar href="/profile" label="Profile" />
      <h1 className="rise px-8 pt-2 font-mincho text-[34px] font-normal">Settings</h1>

      <h2 className={head}>Account</h2>
      <div className="px-8">
        <Row label="Signed in with" i={1}>
          <span className="text-right text-[16px] text-ink-soft">{signedIn}</span>
        </Row>
        <Row label="Units" i={2}>
          <Segmented label="Units" value={settings.units} onChange={(units) => set({ units })} options={[{ value: "C", label: "°C" }, { value: "F", label: "°F" }]} />
        </Row>
        <Row label="Language" i={3}>
          <span className="text-[16px] text-ink-soft">English</span>
        </Row>
        <Row label="Sound when stamping a harvest" i={3}>
          <Switch label="Sound when stamping a harvest" checked={settings.stampSound} onChange={(stampSound) => set({ stampSound })} />
        </Row>
        {LICENCE_ON ? (
          <Link href="/licence" className="rise tap flex min-h-14 items-center justify-between border-b border-rule text-[17px]" style={{ "--i": 3 } as React.CSSProperties}>
            Plan <span className="text-[16px] text-ink-soft">{plan === "offline" ? "Offline ›" : "I have a licence ›"}</span>
          </Link>
        ) : null}
      </div>

      <h2 className={head}>Notes from the field</h2>
      <div className="px-8">
        <Row label="Daily note" i={4}>
          <span className="flex items-center gap-3">
            {settings.dailyRound && allowed ? <input type="time" aria-label="Daily note time" value={settings.dailyRound} onChange={(e) => e.target.value && set({ dailyRound: e.target.value })} className="h-11 bg-transparent font-mincho text-[18px] text-ink" /> : null}
            <Switch label="Daily note" checked={!!settings.dailyRound && allowed} onChange={(on) => (on ? withNotes(() => set({ dailyRound: settings.dailyRound ?? "08:00" })) : set({ dailyRound: null }))} />
          </span>
        </Row>
        {settings.dailyRound && allowed ? (
          <Row label="How often" i={4}>
            <span className="flex flex-wrap items-center justify-end gap-2">
              <Segmented label="How often" value={settings.noteWeekday === null ? "day" : "week"} onChange={(v) => set({ noteWeekday: v === "day" ? null : (settings.noteWeekday ?? 0) })} options={[{ value: "day", label: "Every day" }, { value: "week", label: "Once a week" }]} />
              {settings.noteWeekday !== null ? (
                <select aria-label="Day of the week" value={settings.noteWeekday} onChange={(e) => set({ noteWeekday: Number(e.target.value) })} className="h-11 bg-transparent font-mincho text-[18px] text-ink">
                  {WEEKDAYS.map((d, i) => (
                    <option key={d} value={i}>
                      {d}
                    </option>
                  ))}
                </select>
              ) : null}
            </span>
          </Row>
        ) : null}
        <Row label="Frost warnings" i={5}>
          <Switch label="Frost warnings" checked={settings.frostWarnings && allowed} onChange={(on) => (on ? withNotes(() => set({ frostWarnings: true })) : set({ frostWarnings: false }))} />
        </Row>
        <Row label="Quiet hours" i={6}>
          <span className="flex items-center gap-2 font-mincho text-[18px]">
            <input type="time" aria-label="Quiet from" value={settings.quietHours.from} onChange={(e) => e.target.value && set({ quietHours: { ...settings.quietHours, from: e.target.value } })} className="h-11 bg-transparent text-ink" />
            <span className="text-ink-soft">–</span>
            <input type="time" aria-label="Quiet until" value={settings.quietHours.to} onChange={(e) => e.target.value && set({ quietHours: { ...settings.quietHours, to: e.target.value } })} className="h-11 bg-transparent text-ink" />
          </span>
        </Row>
        {/* True of the code: "closed" only when this phone's push is really claimed (lib/push.ts). */}
        <p className="pt-3 text-[15px] leading-normal text-ink-soft">
          {!allowed
            ? "Notes are off on this phone. Turn one on above to allow them."
            : pushOn
              ? settings.noteWeekday !== null && settings.dailyRound
                ? `The weekly note comes even when Uchibatake is closed, on ${WEEKDAYS[settings.noteWeekday]}s at the time you chose (with a frost line if that night freezes). Frost warnings on other nights come while the app is open. Never during quiet hours.`
                : "The daily note comes even when Uchibatake is closed, at the time you chose (with a frost line if tonight freezes). The evening frost warning comes while the app is open. Never during quiet hours."
              : "Notes arrive while Uchibatake is open or running on this phone. Never during quiet hours."}
          {offline ? ` ${whyNot("offline", "closed-app-notes")}` : null}
        </p>
        {note ? (
          <p role="status" className="pt-2 text-[16px] text-ink-soft">
            {note}
          </p>
        ) : null}
      </div>

      <h2 className={head}>Kitchen list</h2>
      <div className="px-8">
        <KitchenRow i={7} label="Suggest things to grow from our list" hint="Only crops from our catalogue that fit your spaces and the season.">
          <Switch label="Suggest things to grow from our list" checked={settings.kitchenSuggest} onChange={(kitchenSuggest) => set({ kitchenSuggest })} />
        </KitchenRow>
        <KitchenRow i={7} label="Move field items automatically" hint="When the field has something on the list, it moves to From your field.">
          <Switch label="Move field items automatically" checked={settings.kitchenMove} onChange={(kitchenMove) => set({ kitchenMove })} />
        </KitchenRow>
        {notForUs.length ? (
          <div className="rise border-b border-rule py-3" style={{ "--i": 7 } as React.CSSProperties}>
            <p className="text-[16px] text-ink-soft">Not suggested again, on any family phone:</p>
            <ul>
              {notForUs.map((i) => (
                <li key={i.id} className="flex min-h-11 items-center justify-between gap-3 text-[17px]">
                  {i.name}
                  <button type="button" onClick={() => void removeItem(db, i.id)} className="tap inline-flex min-h-11 items-center text-[16px] underline underline-offset-4">
                    Bring back
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      <h2 className={head}>Seasons</h2>
      <div className="px-8">
        <Row label="Lead with" i={7}>
          <Segmented label="Lead with" value={settings.seasonLead} onChange={(seasonLead) => set({ seasonLead })} options={[{ value: "local", label: household.place || "Here" }, { value: "japan", label: "Japan" }]} />
        </Row>
      </div>

      <h2 className={head}>Sensors</h2>
      <div className="px-8">
        <Link href="/sensors" className="rise tap flex min-h-14 items-center justify-between border-b border-rule text-[17px]" style={{ "--i": 8 } as React.CSSProperties}>
          Sensors <span className="text-[16px] text-ink-soft">Optional ›</span>
        </Link>
      </div>

      <h2 className={head}>Plant photo check</h2>
      <div className="px-8">
        <Link href="/settings/photo-check" className="rise tap flex min-h-14 items-center justify-between border-b border-rule text-[17px]" style={{ "--i": 8 } as React.CSSProperties}>
          Your own AI <span className="text-[16px] text-ink-soft">{ownKey ? "On ›" : "Optional ›"}</span>
        </Link>
      </div>

      <h2 className={head}>Share between phones</h2>
      <SharingSection />

      {/* Phone to phone, at home (ADR-0003): for a field without an account (a guest, or Offline). */}
      {session.kind === "guest" ? (
        <>
          <h2 className={head}>Family phones</h2>
          <FamilySection />
        </>
      ) : null}

      <h2 className={head}>Your data</h2>
      <div className="px-8">
        <Link href="/privacy" className="rise tap flex min-h-14 items-center justify-between border-b border-rule text-[17px]" style={{ "--i": 8 } as React.CSSProperties}>
          Privacy <span aria-hidden>›</span>
        </Link>
        <Link href="/sources" className="rise tap flex min-h-14 items-center justify-between border-b border-rule text-[17px]" style={{ "--i": 8 } as React.CSSProperties}>
          Where our advice comes from <span aria-hidden>›</span>
        </Link>
        {/* Offline mode: no analytics at all, so no switch. */}
        {ANALYTICS_ON && !offline ? (
          <>
            <Row label="Help improve Uchibatake" i={9}>
              <Switch label="Help improve Uchibatake" checked={consent === "yes"} onChange={(on) => setConsent(on ? "yes" : "no")} />
            </Row>
            <p className="pb-1 pt-2 text-[15px] leading-normal text-ink-soft">Counts which screens and features are used, and the country and nearest city your connection comes from. Never your plants, notes, photos or address. Off until you turn it on.</p>
          </>
        ) : null}
        <button
          type="button"
          disabled={busy}
          className="rise tap flex min-h-14 w-full items-center justify-between border-b border-rule text-left text-[17px]"
          style={{ "--i": 9 } as React.CSSProperties}
          onClick={doExport}
        >
          Export my field <span className="text-[16px] text-ink-soft">{busy ? "Putting it together…" : "Journal, harvests, readings, photos ›"}</span>
        </button>
        {/* lib/keep.ts: shown only when the browser has said it may clear what's kept here, and nothing else holds a copy. */}
        {session.kind !== "demo" && shared === false && kept === "not-kept" ? (
          <p className="pb-1 pt-2 text-[15px] leading-normal text-ink-soft">This browser hasn&apos;t promised to keep your field, so it may clear it to free up space. Export it now and then to keep a copy.</p>
        ) : null}
        {session.kind !== "demo" ? (
          <>
            <label className="rise tap flex min-h-14 w-full cursor-pointer items-center justify-between border-b border-rule text-[17px]" style={{ "--i": 9 } as React.CSSProperties}>
              Import a field <span className="text-[16px] text-ink-soft">From Export my field, on any phone ›</span>
              <input type="file" accept=".zip,application/zip" className="sr-only" disabled={busy} onChange={(e) => void doImport(e.target.files?.[0]).finally(() => (e.target.value = ""))} />
            </label>
            {importNote ? (
              <p role="status" className="pt-2 text-[16px] text-ink-soft">
                {importNote}
              </p>
            ) : null}
          </>
        ) : null}
        <button type="button" className="rise tap flex min-h-14 w-full items-center text-left text-[17px] text-ink-soft" style={{ "--i": 10 } as React.CSSProperties} onClick={() => setDeleting(true)}>
          {session.kind === "account" ? "Delete account…" : session.kind === "demo" ? "Leave the demo…" : "Delete this field…"}
        </button>
      </div>

      <Sheet open={deleting} onClose={() => setDeleting(false)} title={session.kind === "account" ? "Delete your account?" : session.kind === "demo" ? "Leave the demo?" : "Delete this field?"}>
        <div className="flex flex-col gap-4 px-8 pb-[34px] pt-3">
          {session.kind === "demo" ? (
            <p className="body-copy">The demo goes back to how it was. Nothing of yours is touched.</p>
          ) : (
            <>
              {/* M17b: says exactly what goes. Without sync, the field is only on this phone. */}
              <p className="body-copy">
                This removes your field from this phone: the spaces and plants, the journal, the harvest log and the seed box. It&apos;s only kept here, so we can&apos;t bring it back.
                {session.kind === "account" ? " Your account goes too, and the shared copy of your field if no one else in the family is in it. Family members who joined keep the field on their phones." : ""}
              </p>
              <Hitokoto>You could export your field first, so the memories stay with you.</Hitokoto>
              <Button variant="outline" disabled={busy} onClick={doExport}>
                {busy ? "Putting it together…" : "Export my field first"}
              </Button>
            </>
          )}
          <StatusNote>{note}</StatusNote>
          <Button
            disabled={busy}
            onClick={async () => {
              if (busy) return;
              setBusy(true);
              setNote(null);
              try {
                if (session.kind === "guest") await deleteGuestField();
                else if (session.kind === "account") {
                  // The account on the server first (it needs a connection); then this phone.
                  if (AUTH_CONFIGURED)
                    await deleteAccountEverywhere().catch((e: unknown) => {
                      // Sharing was never set up on this server: there's no account data there to remove.
                      if (!(e instanceof RemoteError && e.kind === "schema")) throw e;
                    });
                  await forgetFieldDB(session.id);
                  forgetRememberedAccount();
                  endSession();
                  await signOutHere().catch(() => undefined);
                } else endSession();
                router.replace("/");
              } catch {
                setNote(isOffline() ? "Deleting your account needs a connection. Nothing was removed." : "That didn't finish. Nothing more was removed; try again.");
                setBusy(false);
              }
            }}
          >
            {session.kind === "demo" ? "Leave the demo" : "Delete everything"}
          </Button>
          <button type="button" className="min-h-11 text-[16px] text-ink-soft" onClick={() => setDeleting(false)}>
            {session.kind === "account" ? "Keep my account" : "Keep it"}
          </button>
        </div>
      </Sheet>
    </div>
  );
}
