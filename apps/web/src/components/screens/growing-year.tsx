"use client";

import { microseasonFor, SEASON_TABLES, type SeasonTable } from "@uchibatake/content";
import { PageLoader } from "@/components/ui/page-loader";
import { useHousehold, usePlantings } from "@/lib/data/hooks";
import { placeOf } from "@uchibatake/core/place-of";
import { useToday } from "@/lib/use-today";
import { sowAndPick, YearRing } from "./year-ring";

/** 08 / C05 The growing year: local seasons as the outer band, 72 microseasons as ticks, sow and harvest dots. */
export function GrowingYear() {
  const household = useHousehold();
  const plantings = usePlantings();
  const today = useToday();
  if (!household || !today || !plantings) return <PageLoader />;
  const now = microseasonFor(today.slice(5)).index;
  const table: SeasonTable | undefined = (household.season_table ? SEASON_TABLES[household.season_table] : undefined) ?? household.seasons ?? undefined;
  const place = placeOf(household);
  const { sow, pick } = sowAndPick(plantings.filter((p) => p.crop_id && p.status === "growing").map((p) => p.crop_id!), place);
  return (
    <div className="pb-9">
      <div className="rise flex flex-col gap-2 px-8 pt-[30px]">
        <h1 className="font-mincho text-[34px] font-normal">The growing year</h1>
        <p className="text-[16px] text-ink-soft">Every microseason, and what your family does in each.</p>
      </div>
      <YearRing now={now} table={table} sow={sow} pick={pick} />
    </div>
  );
}
