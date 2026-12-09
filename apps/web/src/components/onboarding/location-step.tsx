"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { BrushLines } from "@/components/ui/enso";
import { Field } from "@/components/ui/field";
import { PermissionPage } from "@/components/ui/permission";
import { climateWords, frostWords } from "@uchibatake/core/climate";
import { climateFor, nameArea, weatherNow, type WeatherNow } from "@/lib/climate";
import { SPACE_NAMES } from "@/lib/onboarding";
import { roughArea, type Place } from "@uchibatake/core/place";
import { searchPlaces } from "@/lib/place";
import { type Draft } from "./draft";
import { Frame, Heading } from "./flow";

export function LocationStep({ draft, change, next }: { draft: Draft; change: (p: Partial<Draft>) => void; next: () => void }) {
  const [asking, setAsking] = useState(false);
  const [locating, setLocating] = useState(false);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [now, setNow] = useState<WeatherNow | null>(null);
  const [climateState, setClimateState] = useState<"idle" | "loading" | "failed">("idle");
  const aborter = useRef<AbortController | null>(null);
  const place = draft.place;
  // Keep the latest draft for async callbacks (the climate arrives after the place is set).
  const placeRef = useRef(place);
  useEffect(() => {
    placeRef.current = place;
  }, [place]);

  // Town search (Open-Meteo geocoding), debounced.
  useEffect(() => {
    if (q.trim().length < 2) return;
    const t = setTimeout(async () => {
      aborter.current?.abort();
      const ac = (aborter.current = new AbortController());
      try {
        setResults(await searchPlaces(q, ac.signal));
        setNote(null);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setNote("We can't look places up just now. Try again in a moment.");
      }
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  // Once there's a place: the weather now, and its climate (once; kept in the draft).
  const key = place ? `${place.lat},${place.lon}` : null;
  useEffect(() => {
    if (!key) return;
    const [lat, lon] = key.split(",").map(Number);
    const ac = new AbortController();
    weatherNow(lat, lon, ac.signal).then(setNow, () => setNow(null));
    if (!placeRef.current?.climate) {
      setClimateState("loading");
      climateFor(lat, lon, ac.signal).then(
        (climate) => {
          const p = placeRef.current;
          if (p && `${p.lat},${p.lon}` === key) change({ place: { ...p, climate } });
          setClimateState("idle");
        },
        (e) => (e as Error).name !== "AbortError" && setClimateState("failed")
      );
    }
    return () => ac.abort();
    // `change` is stable enough for this: it only writes the draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const locate = () => {
    setAsking(false);
    if (!("geolocation" in navigator)) return setNote("This browser can't share a location. Type a town instead.");
    setLocating(true);
    setNote(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const area = roughArea(pos.coords.latitude, pos.coords.longitude);
        // Name the rough area (OpenStreetMap). If that fails, keep the place and let them name it.
        const named = await nameArea(area.lat, area.lon).catch(() => null);
        change({ place: { name: named?.name ?? "", detail: named?.detail ?? null, country: named?.country ?? null, ...area, found: "location", climate: null } });
        setLocating(false);
      },
      () => {
        setLocating(false);
        setNote("We couldn't get your location. Type a town instead.");
      },
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 600_000 }
    );
  };

  if (asking) return <PermissionPage kind="location" onNotNow={() => setAsking(false)} onAllow={locate} />;

  const firstSpace = draft.where[0] ? SPACE_NAMES[draft.where[0]].toLowerCase() : null;
  const climate = place?.climate ?? null;
  return (
    <Frame step="location" onSkip={next} action={<Button onClick={next}>Continue</Button>}>
      <Heading title="Where are you?" lede={`We follow your own weather and seasons, so the advice fits ${firstSpace ? `your ${firstSpace}` : "where you grow"}.`} />
      <div className="flex flex-col px-8 pt-5">
        {place ? (
          <>
            {place.found === "location" && !place.name ? (
              <Field label="What do you call this place?" placeholder="Your neighbourhood or town" value={place.name} onChange={(e) => change({ place: { ...place, name: e.target.value } })} />
            ) : (
              <div className="rise flex flex-col gap-1 border-b-[1.5px] border-ink pb-2.5">
                <span className="text-[19px]">{place.name}</span>
                {place.detail ? <span className="text-[16px] text-ink-soft">{place.detail}</span> : null}
              </div>
            )}
            <div className="mt-1 flex min-h-11 items-center justify-between gap-2.5 text-[16px] font-medium">
              <span className="flex items-center gap-2.5">
                <span aria-hidden className="h-3 w-3 rounded-full bg-ink" />
                {place.found === "location" ? "Found with your current location" : "Found by name"}
              </span>
              <button
                type="button"
                className="min-h-11 font-normal text-ink-soft underline underline-offset-4"
                onClick={() => {
                  change({ place: null });
                  setNow(null);
                  setClimateState("idle");
                }}
              >
                Change
              </button>
            </div>
            <div className="rise mt-2.5 flex flex-col border border-rule bg-card px-5 pb-1.5 pt-[18px]" aria-live="polite">
              <div className="mb-1.5 flex items-baseline justify-between gap-3">
                <span className="min-w-0 text-[15px] uppercase tracking-[.16em] text-ink-soft">Right now{place.name ? ` in ${place.name}` : ""}</span>
                <span className="flex-none whitespace-nowrap font-mincho text-[22px]">{now ? `${Math.round(now.tempC)}° · ${now.words}` : ""}</span>
              </div>
              {climate ? (
                (
                  [
                    ["Climate", climateWords(climate)],
                    ["First frost", frostWords(climate.firstFrost)],
                    ["Last frost", frostWords(climate.lastFrost)],
                  ] as const
                ).map(([k, v]) => (
                  <div key={k} className="flex items-baseline justify-between border-t border-wash py-[11px]">
                    <span className="text-[16px] text-ink-soft">{k}</span>
                    <span className="font-mincho text-[17px]">{v}</span>
                  </div>
                ))
              ) : climateState === "loading" ? (
                <div className="border-t border-wash py-3">
                  <BrushLines widths={[80, 60, 70]} />
                  <span className="sr-only">Reading your climate</span>
                </div>
              ) : climateState === "failed" ? (
                <p className="border-t border-wash py-3 text-[16px] text-ink-soft">We couldn&apos;t read your climate just now. Your seasons will follow once it loads.</p>
              ) : null}
            </div>
            {place.found === "location" ? <p className="pt-2 text-[15px] text-ink-soft">Place names © OpenStreetMap contributors</p> : null}
          </>
        ) : locating ? (
          <p role="status" className="py-4 text-[17px] text-ink-body">
            Finding where you are…
          </p>
        ) : (
          <>
            <Field label="Town or neighbourhood" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="address-level2" />
            {q.trim().length >= 2 && results.length ? (
              <ul aria-label="Places" className="flex flex-col">
                {results.map((r) => (
                  <li key={`${r.name}-${r.lat}-${r.lon}`}>
                    <button type="button" className="flex min-h-14 w-full flex-col items-start justify-center border-b border-rule text-left" onClick={() => change({ place: { ...r, found: "search", climate: null } })}>
                      <span className="text-[17px]">{r.name}</span>
                      {r.detail ? <span className="text-[16px] text-ink-soft">{r.detail}</span> : null}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <button type="button" className="flex min-h-11 items-center gap-2.5 text-[16px] font-medium" onClick={() => setAsking(true)}>
              <span aria-hidden className="h-3 w-3 rounded-full border-[1.5px] border-ink" />
              Use my current location
            </button>
          </>
        )}
        {note ? (
          <p role="status" className="pt-2 text-[16px] text-ink-soft">
            {note}
          </p>
        ) : null}
        <p className="pt-3.5 text-[16px] leading-normal text-ink-soft">Only used for weather and seasons.</p>
      </div>
    </Frame>
  );
}
