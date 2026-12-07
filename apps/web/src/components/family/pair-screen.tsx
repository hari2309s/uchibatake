"use client";

import { can, whyNot } from "@uchibatake/plans";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Seal } from "@/components/ui/seal";
import { Column } from "@/components/ui/shell";
import { useData } from "@/lib/data/provider";
import { FamilySync, type Progress, type SyncProblem } from "@/lib/family/live";
import { checkJoin, currentPairing, ensurePairing, getPairing, pairCode, phoneName, readCode, rememberPending, replyCode, syncCode, type JoinProblem, type Pairing } from "@/lib/family/pairing";
import { usePlan } from "@/lib/licence";
import { QrCode, QrScan } from "./qr";
import { openFieldFile } from "@/lib/family/file";

/*
 * Phone to phone, at home (ADR-0003). One phone shows its code; the other scans it and shows
 * its reply; the first scans that. Then they connect over the home Wi-Fi (no server of ours),
 * each proves it's family, and they catch each other up. The first time, the scanning phone
 * joins the family's field. Can't scan? Every code can be copied and pasted instead.
 */

const STAGE: Record<Progress["stage"], string> = {
  waiting: "",
  connecting: "Finding the other phone on this Wi-Fi…",
  checking: "Checking it's family…",
  sharing: "Catching up…",
  done: "",
  failed: "",
};

const PROBLEM: Record<SyncProblem, string> = {
  "no-connection": "Couldn't reach the other phone. Both need Uchibatake open, on the same Wi-Fi. Some home routers keep phones apart: then the family phone can send a field file instead (Settings › Family phones › Send a field file), to open here.",
  "not-family": "That phone isn't paired with this field, or has an older code. Pair it again: scan this phone's code on it.",
  "other-field": "That phone holds a different field.",
  broken: "The connection dropped. Nothing is half-changed; try again.",
  "has-field": "Something was added to this phone's field since the code was scanned, so the family's field didn't replace it. Nothing changed.",
};

const JOIN: Record<JoinProblem | "wrong-code" | "not-paired" | "other-field" | "oops", string> = {
  "has-field": "This phone already grows a field of its own, so it can't join another. To bring the family's field here instead, it needs an empty field.",
  "sharing-on": "This field is shared through your account, so it can't join a family's field here.",
  "wrong-code": "That isn't the code to start with. Scan the code on the other phone's screen.",
  "not-paired": "This phone isn't paired with that field yet. On the family phone choose Pair another phone, and scan the code it shows.",
  "other-field": "That code is for a different field.",
  oops: "That didn't work just now. Try again.",
};

export function PairScreen() {
  const params = useSearchParams();
  const role = params.get("as") === "scan" ? "scan" : "show";
  // The pairing code (with the key) for a new phone; a plain sync code for phones already paired.
  const pairNew = params.get("pair") === "1";
  const back = params.get("from") === "start" ? "/start/where" : "/settings";
  const { db, session } = useData();
  const plan = usePlan();
  const [photos, setPhotos] = useState(true);
  const [step, setStep] = useState<"choose" | "code" | "scan" | "reply" | "progress">("choose");
  const [code, setCode] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [joined, setJoined] = useState(false);
  const sync = useRef<FamilySync | null>(null);
  const busy = useRef(false);

  useEffect(() => () => sync.current?.close(), []);

  // The reply code stays on screen while the phones find each other; the view changes once they have.
  const onProgress = (p: Progress) => {
    setProgress(p);
    if (p.stage !== "waiting" && p.stage !== "connecting") setStep("progress");
  };

  // This phone shows its code: the pairing code (the field, its key) the first time, else a sync code; with a connection note.
  const startShowing = async () => {
    if (busy.current) return;
    busy.current = true;
    setNote(null);
    sync.current?.close();
    try {
      // No pairing for the field this phone holds now: a pairing code (with the key), not a sync code.
      const first = !(await currentPairing(db));
      const pairing = await ensurePairing(db);
      sync.current = new FamilySync(db, pairing, { photos, name: phoneName(), join: false }, onProgress);
      const offer = await sync.current.offer();
      setCode(first || pairNew ? pairCode(pairing, offer) : syncCode(pairing, offer));
      setStep("code");
    } catch {
      setNote(JOIN.oops);
    } finally {
      busy.current = false;
    }
  };

  /** The other phone's code, scanned or pasted. False: not accepted (the camera keeps looking). */
  const scanned = async (text: string): Promise<boolean> => {
    // A paste and a camera read at once: the first one is handled, the other ignored.
    if (busy.current) return false;
    busy.current = true;
    setNote(null);
    try {
      const c = readCode(text);
      if (role === "show") {
        if (c?.kind !== "reply" || !(await sync.current!.accept(c.note))) {
          setNote(JOIN["wrong-code"]);
          return false;
        }
        setStep("progress");
        return true;
      }
      let pairing: Pairing;
      let join = false;
      if (c?.kind === "pair") {
        const ok = await checkJoin(db, c.field);
        if (!ok.ok) {
          setNote(JOIN[ok.problem]);
          return false;
        }
        pairing = { field: c.field, key: c.key };
        join = ok.join;
        // A new phone keeps the code waiting (so a field file from them can open here); it's this
        // phone's pairing only once the family's field has arrived.
        if (join) await rememberPending(db, pairing);
      } else if (c?.kind === "sync") {
        const p = await getPairing(db);
        if (!p) {
          setNote(JOIN["not-paired"]);
          return false;
        }
        if (p.field !== c.field) {
          setNote(JOIN["other-field"]);
          return false;
        }
        pairing = p;
      } else {
        setNote(JOIN["wrong-code"]);
        return false;
      }
      setJoined(join);
      sync.current?.close();
      sync.current = new FamilySync(db, pairing, { photos, name: phoneName(), join }, onProgress);
      const reply = await sync.current.answer(c.note);
      if (!reply) {
        setNote(JOIN["wrong-code"]);
        return false;
      }
      setCode(replyCode(reply));
      setStep("reply");
      return true;
    } catch {
      setNote(JOIN.oops);
      return false;
    } finally {
      busy.current = false;
    }
  };

  const p = "text-[17px] leading-[1.6] text-ink-body";
  const allowed = plan === undefined || can(plan, "share-phone");
  return (
    <Column className="page-enter pb-10">
      <div className="flex h-12 items-center px-5">
        <Link href={back} className="tap flex min-h-11 items-center text-[16px] text-ink-soft">
          ‹ Back
        </Link>
      </div>
      <h1 className="rise px-8 pt-2 font-mincho text-[30px] font-normal">{role === "show" ? "Share with a family phone" : "Join a family phone"}</h1>
      <div className="flex flex-col gap-5 px-8 pt-4">
        {session.kind !== "guest" ? (
          <p className={p}>{session.kind === "account" ? "Family phones are for a field without an account. This field shares between phones through your account (Settings › Share between phones)." : "The demo stays on this phone."}</p>
        ) : !allowed ? (
          <p className={p}>{whyNot(plan!, "share-phone")}</p>
        ) : step === "choose" ? (
          <>
            <p className={p}>
              {role === "show"
                ? "Both phones need Uchibatake open, on the same Wi-Fi. This phone shows a code; the other scans it and shows one back; then this one scans that. Nothing goes through our servers."
                : "Open Uchibatake on the family phone too, on the same Wi-Fi, and choose Show my code there. Then scan it here. Nothing goes through our servers."}
            </p>
            <label className="flex min-h-11 items-center justify-between gap-4 text-[17px]">
              Include photos
              <input type="checkbox" checked={photos} onChange={(e) => setPhotos(e.target.checked)} className="h-6 w-6 accent-[var(--ink)]" />
            </label>
            {note ? (
              <p role="status" className="text-[16px] text-ink-soft">
                {note}
              </p>
            ) : null}
            {role === "show" ? (
              <Button variant="accent" onClick={() => void startShowing()}>
                Show my code
              </Button>
            ) : (
              <Button variant="accent" onClick={() => setStep("scan")}>
                Scan their code
              </Button>
            )}
          </>
        ) : step === "code" && code ? (
          <>
            <p className={p}>On the other phone, choose Join a family phone (or Scan their code), and scan this.</p>
            <QrCode text={code} label="This phone's code, for the other phone to scan" />
            <Button variant="accent" onClick={() => setStep("scan")}>
              Now scan their code
            </Button>
          </>
        ) : step === "scan" ? (
          <>
            <p className={p}>{role === "show" ? "Scan the code the other phone is showing now." : "Scan the code on the family phone's screen."}</p>
            <QrScan onCode={scanned} label="The camera, to scan the other phone's code" />
            {note ? (
              <p role="status" className="text-[16px] text-ink-soft">
                {note}
              </p>
            ) : null}
          </>
        ) : step === "reply" && code ? (
          <>
            <p className={p}>Now show this to the first phone, to scan. They&apos;ll connect by themselves.</p>
            <QrCode text={code} label="This phone's reply, for the first phone to scan" />
            {progress?.stage === "connecting" ? <p className="text-[16px] text-ink-soft">Waiting for the first phone to scan it…</p> : null}
          </>
        ) : progress ? (
          <ProgressView progress={progress} joined={joined} />
        ) : null}
      </div>
    </Column>
  );
}

function ProgressView({ progress, joined }: { progress: Progress; joined: boolean }) {
  const { db } = useData();
  const [fileNote, setFileNote] = useState<string | null>(null);
  const p = "text-[17px] leading-[1.6] text-ink-body";
  if (progress.stage === "failed")
    return (
      <div role="status" className="flex flex-col gap-4">
        <p className={p}>{PROBLEM[progress.problem ?? "broken"]}</p>
        <Button variant="outline" onClick={() => location.reload()}>
          Try again
        </Button>
        {progress.problem === "no-connection" ? (
          <label className="tap flex min-h-11 cursor-pointer items-center text-[17px] underline underline-offset-4">
            Open the field file they sent
            <input
              type="file"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                void openFieldFile(db, f).then(
                  (r) => (r.ok ? location.replace("/") : setFileNote("That file couldn't be opened here. Ask for a new one from the family phone (Settings › Family phones).")),
                  () => setFileNote("That didn't work just now. Try again.")
                );
              }}
            />
          </label>
        ) : null}
        {fileNote ? <p className="text-[16px] text-ink-soft">{fileNote}</p> : null}
      </div>
    );
  if (progress.stage === "done")
    return (
      <div role="status" className="flex flex-col gap-5">
        <div className="flex items-center gap-4">
          <Seal kind="済" size={52} press />
          <p className={p}>
            Caught up with {progress.peer ?? "the other phone"}. {progress.got} {progress.got === 1 ? "change" : "changes"} came in
            {progress.photos ? `, with ${progress.photos} ${progress.photos === 1 ? "photo" : "photos"}` : ""}; {progress.sent} went over.
          </p>
        </div>
        <Button variant="accent" onClick={() => location.replace("/")}>
          {joined ? "Open the family's field" : "Back to the field"}
        </Button>
      </div>
    );
  return (
    <p role="status" className={p}>
      {STAGE[progress.stage]}
    </p>
  );
}
