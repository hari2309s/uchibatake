"use client";

import { useLiveQuery } from "dexie-react-hooks";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { useData } from "@/lib/data/provider";
import { makeFieldFile, openFieldFile, shareFile, type OpenProblem } from "@/lib/family/file";
import { currentPairing, getPending, LAST_FAMILY_SYNC, phoneName, renewPairing, setPhoneName } from "@/lib/family/pairing";
import type { ImportProblem } from "@/lib/field-import";
import { usePlan } from "@/lib/licence";
import { can, whyNot } from "@uchibatake/plans";
import { getMeta } from "@/lib/data/db";

const OPEN_WORDS: Record<OpenProblem | ImportProblem, string> = {
  "not-paired": "This phone isn't paired yet. Pair it with the family phone first.",
  "not-a-family-file": "That isn't a family field file. On the other phone: Settings › Family phones › Send a field file.",
  "wrong-family": "That file can't be opened here: it's from another family, or from before a new pairing code. Scan the family phone's code again, then ask for a new file.",
  "not-a-field": "That file doesn't hold a field.",
  newer: "That file comes from a newer Uchibatake. Update the app, then try again.",
  "different-field": "That file holds a different field.",
  "sharing-on": "This field is shared through your account, so files don't come in here.",
};

/** Settings › Family phones (ADR-0003): pair, sync at home, send or open a field file, renew the code. */
export function FamilySection() {
  const { db } = useData();
  const pairing = useLiveQuery(() => currentPairing(db), [db], null);
  const caughtUp = useLiveQuery(() => getMeta<number>(db, LAST_FAMILY_SYNC), [db], undefined);
  const pending = useLiveQuery(() => getPending(db), [db], null);
  const plan = usePlan();
  const [name, setName] = useState(phoneName);
  const [photos, setPhotos] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [renewing, setRenewing] = useState(false);
  const p = "text-[17px] leading-[1.6] text-ink-body";
  const link = "tap flex min-h-11 items-center text-[17px] underline underline-offset-4";

  const send = async () => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      const how = await shareFile(await makeFieldFile(db, { photos }));
      if (how === "saved") setNote("Saved. Send it to the family phone (AirDrop, Nearby Share, email), and open it there: Settings › Family phones › Open a field file.");
      else if (how === "shared") setNote("Sent. Open it on the family phone: Settings › Family phones › Open a field file.");
    } catch {
      setNote("That didn't work just now. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const open = async (file: File | undefined) => {
    if (!file || busy) return;
    setBusy(true);
    setNote(null);
    try {
      const r = await openFieldFile(db, file);
      setNote(r.ok ? (r.changes || r.photos ? `${r.changes} ${r.changes === 1 ? "change" : "changes"}${r.photos ? ` and ${r.photos} ${r.photos === 1 ? "photo" : "photos"}` : ""} came in.` : "Nothing new in that file: this phone was already caught up.") : OPEN_WORDS[r.problem]);
    } catch {
      setNote("That didn't work just now. Try again.");
    } finally {
      setBusy(false);
    }
  };

  // A plan without phone-to-phone sharing says why, where it would be (as the pairing screen does).
  if (plan && !can(plan, "share-phone"))
    return (
      <div className="px-8 pt-2">
        <p className={p}>{whyNot(plan, "share-phone")}</p>
      </div>
    );

  return (
    <div className="flex flex-col gap-2 px-8 pt-2">
      <Field label="This phone's name, on the others" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => setPhoneName(name)} maxLength={40} />
      {!pairing && pending ? (
        <>
          <p className={`${p} pt-3`}>Waiting for the family&apos;s field. Catch up on the same Wi-Fi (the family phone shows its code, this one scans it), or open the field file they send.</p>
          <div className="flex flex-wrap gap-x-6">
            <Link href="/pair?as=scan" className={link}>
              Scan their code
            </Link>
            <label className={`${link} cursor-pointer`}>
              Open a field file
              <input type="file" className="sr-only" disabled={busy} onChange={(e) => void open(e.target.files?.[0]).finally(() => (e.target.value = ""))} />
            </label>
          </div>
        </>
      ) : !pairing ? (
        <>
          <p className={`${p} pt-3`}>Pair a phone to share this field at home, phone to phone: on the same Wi-Fi, or by a file. Nothing goes through our servers.</p>
          <Link href="/pair?as=show" className={link}>
            Pair a family phone
          </Link>
        </>
      ) : (
        <>
          <p className={`${p} pt-3`}>
            {caughtUp
              ? "Paired. To catch up, open Uchibatake on both phones, on the same Wi-Fi: one shows its code, the other scans it."
              : "No family phone has joined yet. On the other phone choose Join a family phone (on its first step, or here in Settings), and show it this phone's code: Pair another phone."}
          </p>
          <div className="flex flex-wrap gap-x-6">
            <Link href="/pair?as=show" className={link}>
              Show my code
            </Link>
            <Link href="/pair?as=scan" className={link}>
              Scan their code
            </Link>
          </div>
          <Link href="/pair?as=show&pair=1" className={link}>
            Pair another phone
          </Link>
          <p className={`${p} pt-3`}>Not on the same Wi-Fi? Send a field file instead. It can only be opened on a paired phone.</p>
          <label className="flex min-h-11 items-center justify-between gap-4 text-[17px]">
            With photos (a bigger file)
            <input type="checkbox" checked={photos} onChange={(e) => setPhotos(e.target.checked)} className="h-6 w-6 accent-[var(--ink)]" />
          </label>
          <div className="flex flex-wrap gap-x-6">
            <button type="button" disabled={busy} onClick={() => void send()} className={link}>
              {busy ? "Putting it together…" : "Send a field file"}
            </button>
            <label className={`${link} cursor-pointer`}>
              Open a field file
              <input type="file" className="sr-only" disabled={busy} onChange={(e) => void open(e.target.files?.[0]).finally(() => (e.target.value = ""))} />
            </label>
          </div>
          <button type="button" onClick={() => setRenewing(true)} className="tap min-h-11 self-start text-[16px] text-ink-soft underline underline-offset-4">
            Make a new pairing code
          </button>
        </>
      )}
      {note ? (
        <p role="status" className="text-[16px] text-ink-soft">
          {note}
        </p>
      ) : null}
      <Sheet open={renewing} onClose={() => setRenewing(false)} title="Make a new pairing code?">
        <div className="flex flex-col gap-4 px-8 pb-[34px] pt-3">
          <p className={p}>For a lost phone, or a code shared too widely. Phones with the old code can&apos;t sync or open new files until they scan a new pairing code (Pair another phone). What&apos;s already on them stays there.</p>
          <Button
            variant="outline"
            onClick={async () => {
              await renewPairing(db);
              setRenewing(false);
              setNote("A new pairing code is ready. Each family phone needs to scan it once: Pair another phone, here.");
            }}
          >
            Make a new code
          </Button>
          <button type="button" className="min-h-11 text-[16px] text-ink-soft" onClick={() => setRenewing(false)}>
            Keep the code
          </button>
        </div>
      </Sheet>
    </div>
  );
}
