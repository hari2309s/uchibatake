"use client";

import { growOf } from "@/lib/onboarding";
import { isMaritime, regionOf, type Place as CropPlace } from "@uchibatake/content";
import { AMSTERDAM, seasonFor, seasonsFromNormals } from "@uchibatake/content";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Column } from "@/components/ui/shell";
import { useData } from "@/lib/data/provider";
import { rememberAccount, rememberedAccount, startAccount } from "@/lib/data/session";
import { finishOnboarding, SPACE_NAMES } from "@/lib/onboarding";
import { seasonTableFor } from "@uchibatake/core/place";
import { firstSeason } from "@uchibatake/core/plan";
import { numberWord } from "@uchibatake/core/words";
import { type Draft } from "./draft";
import { NUMERALS } from "./flow";

export function FirstSeasonView({ draft, today, onBegin }: { draft: Draft; today: string; onBegin: () => void }) {
  const { db, session } = useData();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(false);
  const area = draft.place ? { lat: draft.place.lat, lon: draft.place.lon } : null;
  const table = area ? seasonTableFor(area) : null;
  const summary = draft.place?.climate ?? null;
  // Crop dates come from this place's frost dates and temperatures (maritime places: the RHS dates).
  const climateType = table ? ("temperate" as const) : (summary?.type ?? null);
  const lat = draft.place?.lat;
  const place = useMemo<CropPlace | null>(() => (climateType && lat !== undefined ? { climate: climateType, country: draft.place?.country ?? null, hemisphere: lat < 0 ? -1 : 1, grow: summary ? growOf(summary) : null } : null), [climateType, lat, summary, draft.place?.country]);
  const seasons = table ? AMSTERDAM : summary ? seasonsFromNormals(summary.normals, draft.place?.name || "here") : null;
  const plan = useMemo(() => {
    const spaces = draft.where.map((type) => ({ key: type, type, name: SPACE_NAMES[type] }));
    return place ? firstSeason({ spaces, today, place, likes: draft.likes, region: regionOf(draft.place?.country) }) : { items: [], later: null, meanwhile: null };
  }, [place, draft.where, today, draft.likes, draft.place?.country]);
  const eyebrow = [seasons ? seasonFor(seasons, today.slice(5)).season.name : null, draft.place?.name || null, draft.people > 1 ? `${numberWord(draft.people)} of us` : "just me"].filter(Boolean).join(" · ");

  const begin = async () => {
    setBusy(true);
    setProblem(false);
    try {
      await finishOnboarding(db, draft, plan, today);
      if (session.kind === "account") {
        const prev = rememberedAccount();
        const name = session.name ?? (draft.name.trim() || null);
        if (name !== session.name) startAccount({ id: session.id, email: session.email, name, provider: session.provider });
        rememberAccount({
          id: session.id,
          email: session.email,
          name,
          provider: session.provider,
          place: draft.place?.name || prev?.place || null,
          seasonTable: draft.place ? table : (prev?.seasonTable ?? null),
        });
      }
      onBegin();
    } catch {
      setProblem(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Column>
      <div className="rise flex flex-col gap-2.5 px-8 pt-10">
        <div className="text-[15px] uppercase tracking-[.16em] text-ink-soft">{eyebrow}</div>
        <h1 className="max-w-[280px] font-mincho text-[34px] font-normal leading-[1.2]">Your first season</h1>
        <p className="max-w-[290px] text-[17px] leading-[1.55] text-ink-body">
          {plan.items.length
            ? `${numberWord(plan.items.length).replace(/^./, (c) => c.toUpperCase())} gentle ${plan.items.length === 1 ? "plant" : "plants"} to start.${plan.items.every((i) => i.crop.difficulty === "very-easy" || i.crop.difficulty === "easy") ? " Each one is hard to get wrong." : ""}`
            : !draft.where.length
              ? "Add a space when you're ready, and we'll suggest what to grow there."
              : !draft.place
                ? "Tell us where you are, and we'll suggest a few gentle plants that suit your weather."
                : !place
                  ? "We're still reading your climate. Your first suggestions will follow."
                  : !place.grow && !isMaritime(place)
                    ? "We don't have growing dates for your climate yet, so we won't guess."
                    : "Nothing we'd start in your spaces right now. We'll suggest something as the season turns."}
        </p>
      </div>
      {plan.items.length ? (
        <ol className="flex flex-col px-8 pt-5">
          {plan.items.map((item, i) => (
            <li key={item.crop.id} className="rise flex gap-[18px] border-t border-rule py-4 last:border-b" style={{ "--i": i + 2 } as React.CSSProperties}>
              <span aria-hidden className="w-5 font-mincho text-[20px]">
                {NUMERALS[i]}
              </span>
              <div className="flex flex-1 flex-col gap-1">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-mincho text-[22px]">{item.crop.name}</span>
                  <span className="text-[16px] text-ink-soft">{item.space.name}</span>
                </div>
                <span className="text-[16px] leading-normal text-ink-body">{item.line}</span>
              </div>
            </li>
          ))}
        </ol>
      ) : null}
      {plan.meanwhile ? (
        <div className="rise flex flex-col gap-1 px-8 pt-5" style={{ "--i": plan.items.length + 2 } as React.CSSProperties}>
          <span className="text-[16px] text-ink-soft">Something quick to watch meanwhile, indoors:</span>
          <div className="flex items-baseline justify-between gap-3 border-t border-rule pt-3">
            <span className="font-mincho text-[22px]">{plan.meanwhile.crop.name}</span>
            <span className="text-[16px] text-ink-soft">{plan.meanwhile.space.name}</span>
          </div>
          <span className="text-[16px] leading-normal text-ink-body">{plan.meanwhile.line}</span>
        </div>
      ) : null}
      {plan.later ? (
        <p className="rise px-8 pl-[70px] pt-4 text-[16px] leading-normal text-ink-soft" style={{ "--i": plan.items.length + 2 } as React.CSSProperties}>
          {plan.later.line}
        </p>
      ) : null}
      <div className="mt-auto flex flex-col gap-2.5 px-8 pb-[34px] pt-8">
        {problem ? (
          <p role="status" className="text-center text-[16px] text-ink-soft">
            That didn&apos;t save. Nothing has changed; try again.
          </p>
        ) : null}
        <Button variant="accent" disabled={busy} onClick={begin}>
          Begin my season
        </Button>
      </div>
    </Column>
  );
}
