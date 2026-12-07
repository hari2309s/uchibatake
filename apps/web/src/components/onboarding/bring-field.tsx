"use client";

import { useState } from "react";
import { useData } from "@/lib/data/provider";
import { importField, type ImportProblem } from "@/lib/field-import";

const WORDS: Record<ImportProblem, string> = {
  "not-a-field": "That isn't a field from Uchibatake. On the other phone: Settings › Export my field, then choose that ZIP here.",
  newer: "That field comes from a newer Uchibatake. Update the app, then try again.",
  "different-field": "This phone already has a field of its own, so that one can't come in here.",
  "sharing-on": "This field is shared through your account; it comes to this phone when you sign in.",
};

/** On the first onboarding step: a new phone can bring a whole field instead of starting one (ADR-0003). */
export function BringField() {
  const { db } = useData();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const bring = async (file: File | undefined) => {
    if (!file || busy) return;
    setBusy(true);
    setNote(null);
    try {
      const r = await importField(db, file);
      if (r.ok) {
        setNote("Your field is here. Opening it…");
        setTimeout(() => location.replace("/"), 900);
        return;
      }
      setNote(WORDS[r.problem]);
    } catch {
      setNote("That didn't work just now. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mx-8 mt-8 flex flex-col gap-1 border-t border-rule pt-5">
      <span className="text-[16px] text-ink-soft">Moving from another phone?</span>
      <label className="tap flex min-h-11 cursor-pointer items-center text-[17px] underline underline-offset-4">
        {busy ? "Bringing it over…" : "Bring your field"}
        <input type="file" accept=".zip,application/zip" className="sr-only" disabled={busy} onChange={(e) => void bring(e.target.files?.[0]).finally(() => (e.target.value = ""))} />
      </label>
      <span className="text-[15px] leading-normal text-ink-soft">On the old phone: Settings › Export my field. Send the ZIP here (AirDrop, Nearby Share, email), then choose it.</span>
      {note ? (
        <p role="status" className="pt-1 text-[16px] text-ink-soft">
          {note}
        </p>
      ) : null}
    </div>
  );
}
