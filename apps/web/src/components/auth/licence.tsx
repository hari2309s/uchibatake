"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BackBar } from "@/components/ui/bars";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Hitokoto } from "@/components/ui/notes";
import { Seal } from "@/components/ui/seal";
import { Column } from "@/components/ui/shell";
import { Sheet } from "@/components/ui/sheet";
import { readSession, startGuest } from "@/lib/data/session";
import { activate, LICENCE_ON, licenceDay as day, saveLicenceKey, takeOffLicence, useLicence, type ActivateResult } from "@/lib/licence";
import { StatusNote } from "@/components/ui/status-note";

type Problem = Extract<ActivateResult, { ok: false }>;

function problemWords(p: Problem): string {
  switch (p.problem) {
    case "key":
      return "That isn't a licence key we recognise. Check it was copied whole, or open the link in your receipt.";
    case "full":
      return `This licence is already on all ${p.seats ?? "its"} phones it's for.`;
    case "refunded":
      return "This licence was refunded, so it can't be switched on.";
    case "unknown":
      return "We can't find this licence yet. If you've only just bought it, try again in a few minutes.";
    case "offline":
      return "Switching it on needs a connection, once. After that it works with no connection at all.";
    case "not-set-up":
      return "Licences aren't set up on this copy of Uchibatake.";
    default:
      return "That didn't work just now. Try again in a little while.";
  }
}

/** The Offline licence on this phone: switch it on with a key (or the link from the receipt), see it, take it off. */
export function LicenceScreen() {
  const router = useRouter();
  const state = useLicence();
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [removing, setRemoving] = useState(false);
  const [takenOff, setTakenOff] = useState<"freed" | "kept" | null>(null);

  // The receipt's link carries the key after "#" (never sent to any server): fill it in, then take it out of the address.
  // Also when the link is opened while this screen is already open (only the part after "#" changes).
  useEffect(() => {
    const take = () => {
      const hash = decodeURIComponent(window.location.hash.slice(1));
      if (!hash) return;
      window.history.replaceState(window.history.state, "", window.location.pathname);
      setKey(hash);
    };
    queueMicrotask(take);
    window.addEventListener("hashchange", take);
    return () => window.removeEventListener("hashchange", take);
  }, []);

  const switchOn = async () => {
    if (busy || !key.trim()) return;
    setBusy(true);
    setProblem(null);
    const r = await activate(key);
    setBusy(false);
    if (!r.ok) setProblem(r);
    else {
      setKey("");
      setTakenOff(null);
    }
  };

  const openField = () => {
    // No account with Offline: a field of your own on this phone.
    if (!readSession()) startGuest();
    router.push("/");
  };

  const p = "body-copy";
  return (
    <Column className="page-enter pb-10">
      <BackBar href="/settings" label="Settings" />
      <h1 className="rise px-8 pt-2 font-mincho text-[34px] font-normal">Your licence</h1>
      {!LICENCE_ON ? (
        <p className={`rise px-8 pt-4 ${p}`}>Licences aren&apos;t set up on this copy of Uchibatake.</p>
      ) : state === undefined ? null : state.kind === "active" ? (
        <div className="flex flex-col gap-6 px-8 pt-4">
          <div className="rise flex items-center gap-4" style={{ "--i": 1 } as React.CSSProperties}>
            <Seal kind="済" size={52} press />
            <p className={p}>Offline is on for this phone. It works with no connection from now on.</p>
          </div>
          <p className="rise text-[16px] text-ink-soft" style={{ "--i": 2 } as React.CSSProperties}>
            For up to {state.licence.seats} phones in your household. Bought {day(state.licence.issued)}. Updates included.
          </p>
          {/* The same three things lib/plans says Offline leaves out (whyNot), in one breath here. */}
          <Hitokoto className="rise">Not part of Offline, because they need our servers: the plant photo check (unless you add your own AI key in Settings) and notes while the app is closed (Field includes them), and sharing away from home (Field+). At home, phones share phone to phone: Settings › Family phones.</Hitokoto>
          <Button variant="accent" onClick={openField}>
            Open my field
          </Button>
          <div className="flex flex-col gap-1">
            <button type="button" className="tap min-h-11 self-start text-[16px] text-ink-soft underline underline-offset-4" onClick={() => void saveLicenceKey()}>
              Save my licence key
            </button>
            <p className="text-[15px] leading-normal text-ink-soft">A small text file with the key and its link, for a password manager or somewhere safe.</p>
          </div>
          <button type="button" className="tap min-h-11 self-start text-[16px] text-ink-soft underline underline-offset-4" onClick={() => setRemoving(true)}>
            Take it off this phone
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-5 px-8 pt-4">
          {takenOff ? (
            <StatusNote>
              {takenOff === "freed"
                ? "Taken off this phone. Its place on the licence is free for another phone."
                : "Taken off this phone. With no connection, it still counts as one of the licence's phones, so switching it on here again is fine."}
            </StatusNote>
          ) : null}
          {state.kind === "refunded" ? <p className={`rise ${p}`}>This licence was refunded, so Offline is off on this phone. Your field is still here.</p> : null}
          {state.kind === "invalid" ? <p className={`rise ${p}`}>The licence kept on this phone doesn&apos;t check out here. Paste your key again to switch it on.</p> : null}
          <p className={`rise ${p}`} style={{ "--i": 1 } as React.CSSProperties}>
            Paste the key from your receipt, or open the link in it on this phone.
          </p>
          <Field label="Your licence key" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder="UCHI1-…" className="rise" />
          <StatusNote>{problem ? problemWords(problem) : null}</StatusNote>
          <Button variant="accent" disabled={busy || !key.trim()} onClick={switchOn}>
            {busy ? "Switching it on…" : "Switch on Offline"}
          </Button>
          <p className="text-[15px] leading-normal text-ink-soft">Switching it on needs a connection, once. Only the licence and a code for this phone are sent, so we can count its phones.</p>
        </div>
      )}
      <Sheet open={removing} onClose={() => setRemoving(false)} title="Take the licence off this phone?">
        <div className="flex flex-col gap-4 px-8 pb-[34px] pt-3">
          <p className={p}>Your field stays. With a connection, this phone&apos;s place on the licence is freed for another phone. Without one, it still counts, and switching it on here again is fine.</p>
          <Button
            variant="outline"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const r = await takeOffLicence();
              setBusy(false);
              setTakenOff(r);
              setRemoving(false);
            }}
          >
            {busy ? "Taking it off…" : "Take it off"}
          </Button>
        </div>
      </Sheet>
    </Column>
  );
}
