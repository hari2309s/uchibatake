"use client";

import { createContext, useContext, useEffect, useMemo } from "react";
import { getMeta, setMeta } from "./data/db";
import { useHousehold, useNoticesOn, useTasksForDay } from "./data/hooks";
import type { Notice, Task } from "@uchibatake/core/types";
import { noticeStands, taskStands } from "@uchibatake/core/weather";
import { useData } from "./data/provider";
import { useForecast, type ForecastState } from "./forecast";
import { useToday } from "./use-today";
import { applyForecast } from "./apply-forecast";
import { applyFishDay } from "./fish-day";

const Ctx = createContext<ForecastState>({ forecast: null, offline: false, failed: false, retry: () => {} });

export const useForecastState = () => useContext(Ctx);

/**
 * Today's notice worth showing: the first one the newest forecast still says (core/weather noticeStands), so
 * a frost called off never sits beside "No frost this week", and a heavy-rain notice still standing shows.
 */
export function useStandingNotice(day: string | null | undefined): Notice | null | undefined {
  const notices = useNoticesOn(day);
  const { forecast } = useForecastState();
  return useMemo(() => (notices ? (notices.find((n) => noticeStands(n, forecast)) ?? null) : undefined), [notices, forecast]);
}

/** A day's jobs, without a fleece job for a frost the newest forecast has called off (core/weather taskStands). */
export function useStandingTasks(day: string): Task[] | undefined {
  const tasks = useTasksForDay(day);
  const { forecast } = useForecastState();
  return useMemo(() => tasks?.filter((t) => taskStands(t, forecast)), [tasks, forecast]);
}

/** One forecast for the whole app, and the rules applied to the field once per new forecast. */
export function ForecastProvider({ children }: { children: React.ReactNode }) {
  const { db, session, householdId } = useData();
  const household = useHousehold();
  const today = useToday();
  const raw = useForecast(db, household?.area ?? null);
  // A kept forecast from an earlier day: drop the days that have passed, so "today" is today (offline after midnight).
  const forecast = useMemo(() => {
    const days = raw.forecast && today ? raw.forecast.days.filter((d) => d.date >= today) : [];
    return raw.forecast && days.length ? (days.length === raw.forecast.days.length ? raw.forecast : { ...raw.forecast, days }) : null;
  }, [raw.forecast, today]);
  // The same value until something in it changes: every screen reading the forecast re-renders only then.
  const state = useMemo<ForecastState>(
    () => ({ forecast, failed: raw.failed, retry: raw.retry, offline: raw.offline || (!!raw.forecast && !forecast) }),
    [forecast, raw.failed, raw.retry, raw.offline, raw.forecast]
  );
  const at = state.forecast?.at;

  useEffect(() => {
    // The demo keeps its own story (its frost night is part of the design), so it isn't changed by today's weather.
    if (!state.forecast || !today || session.kind === "demo") return;
    const f = state.forecast;
    let cancelled = false;
    (async () => {
      if ((await getMeta<string>(db, "forecastAppliedAt")) === `${f.at}:${today}` || cancelled) return;
      await applyForecast(db, f, householdId, today);
      await setMeta(db, "forecastAppliedAt", `${f.at}:${today}`);
    })().catch(() => {
      // Rules are applied again with the next forecast; nothing to show the family.
    });
    return () => {
      cancelled = true;
    };
    // Keyed by the forecast's time, not the object: the same forecast read again is applied once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, db, householdId, today, session.kind]);

  // The fish's daily jobs need no forecast: feeding goes by the water's own temperature.
  useEffect(() => {
    if (!today || session.kind === "demo") return;
    (async () => {
      if ((await getMeta<string>(db, "fishDayAt")) === today) return;
      await applyFishDay(db, today);
      await setMeta(db, "fishDayAt", today);
    })().catch(() => {
      // Tried again the next time the app opens.
    });
  }, [db, today, session.kind]);

  return <Ctx.Provider value={state}>{children}</Ctx.Provider>;
}
