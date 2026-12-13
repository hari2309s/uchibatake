"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import { BackBar } from "@/components/ui/bars";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { PageLoader } from "@/components/ui/page-loader";
import { useData } from "@/lib/data/provider";
import { forgetOwnKey, getOwnKey, listModels, OLLAMA_URL, PROVIDER, PROVIDERS, saveOwnKey, setOwnModel, type OwnKey, type Provider, type SaveResult } from "@/lib/own-key";

const WORDS: Record<Exclude<SaveResult, "saved">, (name: string) => string> = {
  "wrong-key": (name) => `${name} didn't recognise that key. Check it and try again.`,
  offline: (name) => `This needs a connection, to check the key with ${name}.`,
  "not-now": (name) => `We couldn't reach ${name} just now. Try again in a moment.`,
  "no-ollama": () => "We couldn't reach Ollama at that address. Is it running, and does it allow this app (below)?",
  "no-models": (name) => `${name} has no models for this key yet.`,
};

const select = "h-11 w-full border-b border-rule bg-transparent text-[17px] text-ink";

/** The plant photo check with the family's own AI: a provider's key, or Ollama on their own computer. Kept on this phone, used only from it. */
export function OwnKeyView() {
  const { db } = useData();
  const own = useLiveQuery(() => getOwnKey(db), [db]);
  if (own === undefined) return <PageLoader back={{ href: "/settings", label: "Settings" }} />;
  return (
    <div className="pb-10">
      <BackBar href="/settings" label="Settings" />
      <h1 className="rise px-8 pt-2 font-mincho text-[30px] font-normal">Your own AI</h1>
      <div className="flex flex-col gap-4 px-8 pt-4">
        <p className="rise body-copy" style={{ "--i": 1 } as React.CSSProperties}>
          The plant photo check reads a photo with an AI you choose: your own key from a provider, or a model running on your own computer. We don&apos;t run any AI ourselves. The photo goes from this phone straight there, never through us, and we never see the key. Without one, the check still works from what you see.
        </p>
        <p className="rise text-[16px] leading-normal text-ink-soft" style={{ "--i": 2 } as React.CSSProperties}>
          Your choice stays on this phone. It isn&apos;t shared with your family&apos;s phones or put in Export my field. Choose a key with a spending limit.
        </p>
        {own ? <Saved own={own} /> : <AddKey />}
      </div>
    </div>
  );
}

function AddKey() {
  const { db } = useData();
  const [provider, setProvider] = useState<Provider>("openrouter");
  const [draft, setDraft] = useState("");
  const [url, setUrl] = useState(OLLAMA_URL);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const info = PROVIDER[provider];
  const home = provider === "ollama";
  const save = async () => {
    setBusy(true);
    setNote(null);
    const r = await saveOwnKey(db, provider, draft, url);
    setBusy(false);
    if (r === "saved") setDraft("");
    else setNote(WORDS[r](info.name));
  };
  return (
    <form
      className="rise flex flex-col gap-3 pt-2"
      style={{ "--i": 3 } as React.CSSProperties}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label className="flex flex-col gap-1">
        <span className="text-[16px] text-ink-soft">Where the photo goes</span>
        <select
          className={select}
          value={provider}
          onChange={(e) => {
            setProvider(e.target.value as Provider);
            setNote(null);
          }}
        >
          {PROVIDERS.map((p) => (
            <option key={p} value={p}>
              {PROVIDER[p].name}
            </option>
          ))}
        </select>
      </label>
      {home ? (
        <>
          <Field label="Ollama's address" type="url" inputMode="url" autoComplete="off" spellCheck={false} value={url} onChange={(e) => setUrl(e.target.value)} />
          <p className="text-[16px] leading-normal text-ink-soft">
            Ollama runs a model on a computer at home, so the photo never leaves your house. Pull a model that reads images (such as gemma3), and let this app reach it: start Ollama with OLLAMA_ORIGINS set to <span className="break-all font-mono text-[15px]">{typeof window !== "undefined" ? window.location.origin : ""}</span>. It works when you open Uchibatake on that same computer; a phone can&apos;t reach a plain http address on your Wi-Fi.
          </p>
        </>
      ) : (
        <Field label={`${info.name} key`} type="password" autoComplete="off" spellCheck={false} value={draft} onChange={(e) => setDraft(e.target.value)} />
      )}
      <Button type="submit" disabled={busy || (!home && !draft.trim())}>
        {busy ? "Checking…" : home ? "Check and use it" : "Check and save"}
      </Button>
      {note ? (
        <p role="status" className="text-[16px] text-ink-soft">
          {note}
        </p>
      ) : null}
      {info.keys ? (
        <a href={info.keys} target="_blank" rel="noreferrer" className="tap min-h-11 self-start text-[16px] underline underline-offset-4">
          Get a key from {info.name}
        </a>
      ) : null}
    </form>
  );
}

function Saved({ own }: { own: OwnKey }) {
  const { db } = useData();
  const [models, setModels] = useState<string[] | null>(null);
  useEffect(() => {
    let on = true;
    void listModels(own.provider, own.key, own.url).then((r) => on && setModels(r.ok ? r.models : []));
    return () => {
      on = false;
    };
  }, [own.provider, own.key, own.url]);
  const choices = models && models.length ? (models.includes(own.model) ? models : [own.model, ...models]) : [own.model];
  return (
    <div className="rise flex flex-col gap-3 pt-2" style={{ "--i": 3 } as React.CSSProperties}>
      <div className="flex min-h-14 items-center justify-between gap-3 border-y border-rule">
        <span className="text-[17px]">{PROVIDER[own.provider].name}</span>
        <span className="text-right text-[16px] text-ink-soft">{own.provider === "ollama" ? own.url : `Saved · ends in ${own.key.slice(-4)}`}</span>
      </div>
      <label className="flex flex-col gap-1">
        <span className="text-[16px] text-ink-soft">Model</span>
        <select className={select} value={own.model} onChange={(e) => void setOwnModel(db, e.target.value)}>
          {choices.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </label>
      <p className="text-[16px] leading-normal text-ink-soft">
        {models === null ? "Asking for the list of models…" : "Choose one that reads images. Free models have daily limits; paid ones are charged by the provider, a little per photo."}
      </p>
      <Button variant="outline" size="sm" onClick={() => void forgetOwnKey(db)}>
        {own.provider === "ollama" ? "Stop using Ollama" : "Remove the key"}
      </Button>
    </div>
  );
}
