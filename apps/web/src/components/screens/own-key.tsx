"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { BackBar } from "@/components/ui/bars";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { PageLoader } from "@/components/ui/page-loader";
import { useData } from "@/lib/data/provider";
import { forgetOwnKey, getOwnKey, saveOwnKey, type SaveResult } from "@/lib/own-key";

const WORDS: Record<Exclude<SaveResult, "saved">, string> = {
  "wrong-key": "OpenRouter didn't recognise that key. Check it and try again.",
  offline: "This needs a connection, to check the key with OpenRouter.",
  "not-now": "We couldn't reach OpenRouter just now. Try again in a moment.",
};

/** The plant photo check with the family's own OpenRouter key: kept on this phone, used only from it. */
export function OwnKeyView() {
  const { db } = useData();
  const own = useLiveQuery(() => getOwnKey(db), [db]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  if (own === undefined) return <PageLoader back={{ href: "/settings", label: "Settings" }} />;

  const save = async () => {
    setBusy(true);
    setNote(null);
    const r = await saveOwnKey(db, draft);
    setBusy(false);
    if (r === "saved") setDraft("");
    else setNote(WORDS[r]);
  };

  return (
    <div className="pb-10">
      <BackBar href="/settings" label="Settings" />
      <h1 className="rise px-8 pt-2 font-mincho text-[30px] font-normal">Your own AI key</h1>
      <div className="flex flex-col gap-4 px-8 pt-4">
        <p className="rise body-copy" style={{ "--i": 1 } as React.CSSProperties}>
          The plant photo check reads a photo with your own OpenRouter key. We don&apos;t run any AI ourselves: the photo goes from this phone straight to OpenRouter, never through us, and we never see the key. Without a key, the check still works from what you see.
        </p>
        <p className="rise text-[16px] leading-normal text-ink-soft" style={{ "--i": 2 } as React.CSSProperties}>
          The key stays on this phone. It isn&apos;t shared with your family&apos;s phones or put in Export my field. Choose a key with a spending limit.
        </p>
        {own ? (
          <div className="rise flex flex-col gap-3 pt-2" style={{ "--i": 3 } as React.CSSProperties}>
            <div className="flex min-h-14 items-center justify-between border-y border-rule">
              <span className="text-[17px]">OpenRouter key</span>
              <span className="text-[16px] text-ink-soft">Saved · ends in {own.key.slice(-4)}</span>
            </div>
            <Button variant="outline" size="sm" onClick={() => void forgetOwnKey(db)}>
              Remove the key
            </Button>
          </div>
        ) : (
          <form
            className="rise flex flex-col gap-3 pt-2"
            style={{ "--i": 3 } as React.CSSProperties}
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <Field label="OpenRouter key" type="password" autoComplete="off" spellCheck={false} value={draft} onChange={(e) => setDraft(e.target.value)} />
            <Button type="submit" disabled={busy || !draft.trim()}>
              {busy ? "Checking…" : "Check and save"}
            </Button>
            {note ? (
              <p role="status" className="text-[16px] text-ink-soft">
                {note}
              </p>
            ) : null}
            <a href="https://openrouter.ai/keys" target="_blank" rel="noreferrer" className="tap min-h-11 self-start text-[16px] underline underline-offset-4">
              Get a key from OpenRouter
            </a>
          </form>
        )}
      </div>
    </div>
  );
}
