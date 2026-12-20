"use client";

import { createContext, useContext, useEffect, useMemo } from "react";
import { getMeta, setMeta } from "./data/db";
import { useHousehold, useNoticesOn, useTasksForDay } from "./data/hooks";
import type { Notice, Task } from "@uchibatake/core/types";
import { forecastMayChange, freshNotice, freshTask, noticeStands, taskStands } from "@uchibatake/core/weather";
import { useData } from "./data/provider";
import { useForecast, type ForecastState } from "./forecast";
import { useToday } from "./use-today";
import { applyForecast } from "./apply-forecast";
import { applyFishDay } from "./fish-day";
import { storyForecast } from "./demo/forecast";

const Ctx = createContext<ForecastState>({ forecast: null, ready: false, offline: false, failed: false, retry: () => {} });

export const useForecastState = () => useContext(Ctx);

/**
 * Today's notice worth showing: the first one the newest forecast still says (core/weather noticeStands), so
 * a frost called off never sits beside "No frost this week", and a heavy-rain notice still standing shows.
 * With the newest forecast's numbers (freshNotice: a frost that deepened says so). Undefined while the kept
 * forecast is still being read, if there's a rule-made notice it could call off: none is shown and taken away.
 */
export function useStandingNotice(day: string | null | undefined): Notice | null | undefined {
  const notices = useNoticesOn(day);
  const { forecast, ready } = useForecastState();
  return useMemo(() => {
    if (!notices) return undefined;
    if (!ready && notices.some((n) => n.id.startsWith("weather:"))) return undefined;
    const n = notices.find((x) => noticeStands(x, forecast));
    return n ? freshNotice(n, forecast) : null;
  }, [notices, forecast, ready]);
}

/**
 * A day's jobs as the newest forecast has them: without a job made from an earlier forecast that this one
 * calls off (core/weather taskStands: the fleece for a frost called off, closing a cold frame on a night
 * gone mild), and with its numbers (freshTask). While the kept forecast is read, such jobs wait.
 */
export function useStandingTasks(day: string): Task[] | undefined {
  const tasks = useTasksForDay(day);
  const { forecast, ready } = useForecastState();
  return useMemo(() => tasks?.filter((t) => (ready ? taskStands(t, forecast) : !forecastMayChange(t))).map((t) => freshTask(t, forecast)), [tasks, forecast, ready]);
}

/** One notice, as the newest forecast has it (the notice screen): its low as forecast now, not when it was made. */
export function useFreshNotice<N extends Notice | null | undefined>(notice: N): N {
  const { forecast } = useForecastState();
  return useMemo(() => (notice ? (freshNotice(notice, forecast) as N) : notice), [notice, forecast]);
}

/** One forecast for the whole app, and the rules applied to the field once per new forecast. */
export function ForecastProvider({ children }: { children: React.ReactNode }) {
  const { db, session, householdId } = useData();
  const household = useHousehold();
  const today = useToday();
  const demo = session.kind === "demo";
  const householdRead = household !== undefined;
  // The demo has its own story forecast (lib/demo/forecast.ts), so its weather agrees with its frost night.
  const raw = useForecast(db, demo ? null : (household?.area ?? null));
  const story = useMemo(() => (demo && today ? storyForecast(today) : null), [demo, today]);
  // A kept forecast from an earlier day: drop the days that have passed, so "today" is today (offline after midnight).
  const forecast = useMemo(() => {
    if (demo) return story;
    const days = raw.forecast && today ? raw.forecast.days.filter((d) => d.date >= today) : [];
    return raw.forecast && days.length ? (days.length === raw.forecast.days.length ? raw.forecast : { ...raw.forecast, days }) : null;
  }, [demo, story, raw.forecast, today]);
  // The same value until something in it changes: every screen reading the forecast re-renders only then.
  const state = useMemo<ForecastState>(
    // Not ready while the household (and so its area) is still loading: "no area" isn't known yet then.
    () => ({ forecast, ready: demo ? !!story : householdRead && raw.ready, failed: demo ? false : raw.failed, retry: raw.retry, offline: demo ? false : raw.offline || (!!raw.forecast && !forecast) }),
    [demo, story, forecast, householdRead, raw.ready, raw.failed, raw.retry, raw.offline, raw.forecast]
  );
  const at = state.forecast?.at;

  useEffect(() => {
    // The demo keeps its own story (its frost night is part of the design), so it isn't changed by today's weather.
    if (!state.forecast || !today || demo) return;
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
  }, [at, db, householdId, today, demo]);

  // The fish's daily jobs need no forecast: feeding goes by the water's own temperature.
  useEffect(() => {
    if (!today || demo) return;
    (async () => {
      if ((await getMeta<string>(db, "fishDayAt")) === today) return;
      await applyFishDay(db, today);
      await setMeta(db, "fishDayAt", today);
    })().catch(() => {
      // Tried again the next time the app opens.
    });
  }, [db, today, demo]);

  return <Ctx.Provider value={state}>{children}</Ctx.Provider>;
}
