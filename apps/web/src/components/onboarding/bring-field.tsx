"use client";

import { useState } from "react";
import { useData } from "@/lib/data/provider";
import { importField, type ImportProblem } from "@/lib/field-import";
import { openFieldFile, type OpenProblem } from "@/lib/family/file";
import Link from "next/link";
import { TRY_AGAIN } from "@/lib/calm-words";

const WORDS: Record<ImportProblem | OpenProblem, string> = {
  "not-paired": "That's a family field file. First choose Join a family phone below and scan the family phone's code; then choose the file again.",
  "wrong-family": "That family file can't be opened here: it's from another family, or from before a new pairing code. Scan the family phone's code again.",
  "not-a-family-file": "That isn't a field from Uchibatake.",
  "not-a-field": "That isn't a field from Uchibatake. On the other phone: Settings › Export my field, then choose that ZIP here.",
  newer: "That field comes from a newer Uchibatake. Update the app, then try again.",
  "different-field": "This phone already has a field of its own, so that one can't come in here.",
  "sharing-on": "This field is shared through your account; it comes to this phone when you sign in.",
};

/** On the first onboarding step: a new phone can bring a whole field instead of starting one (ADR-0003). */
export function BringField() {
  const { db, session } = useData();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const bring = async (file: File | undefined) => {
    if (!file || busy) return;
    setBusy(true);
    setNote(null);
    try {
      // A family field file (from Family phones) or a ZIP from Export my field.
      const head = new TextDecoder().decode(new Uint8Array(await file.slice(0, 8).arrayBuffer()));
      const r = head === "UCHIFAM1" ? await openFieldFile(db, file) : await importField(db, file);
      if (r.ok) {
        setNote("Your field is here. Opening it…");
        setTimeout(() => location.replace("/"), 900);
        return;
      }
      setNote(WORDS[r.problem]);
    } catch {
      setNote(TRY_AGAIN);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mx-8 mt-8 flex flex-col gap-1 border-t border-rule pt-5">
      <span className="text-[16px] text-ink-soft">Moving from another phone?</span>
      <label className="tap flex min-h-11 cursor-pointer items-center text-[17px] underline underline-offset-4">
        {busy ? "Bringing it over…" : "Bring your field"}
        <input type="file" accept=".zip,application/zip,.uchibatake" className="sr-only" disabled={busy} onChange={(e) => void bring(e.target.files?.[0]).finally(() => (e.target.value = ""))} />
      </label>
      <span className="text-[15px] leading-normal text-ink-soft">On the old phone: Settings › Export my field. Send the ZIP here (AirDrop, Nearby Share, email), then choose it. A family field file opens here too, once you&apos;ve scanned the family phone&apos;s code.</span>
      {/* Family phones are for a field without an account (an account shares through the server). */}
      {session.kind === "guest" ? (
        <>
          <span className="pt-4 text-[16px] text-ink-soft">Joining a family that already grows here?</span>
          <Link href="/pair?as=scan&from=start" className="tap flex min-h-11 items-center text-[17px] underline underline-offset-4">
            Join a family phone
          </Link>
          <span className="text-[15px] leading-normal text-ink-soft">On their phone: Settings › Family phones › Pair a family phone. Then scan the code it shows.</span>
        </>
      ) : null}
      {note ? (
        <p role="status" className="pt-1 text-[16px] text-ink-soft">
          {note}
        </p>
      ) : null}
    </div>
  );
}
