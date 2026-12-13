import type { Place } from "@uchibatake/content";
import type { Household } from "./types.ts";

/** The household's place, for crop dates: climate, hemisphere, frost dates and temperatures. Null until it's known. */
export function placeOf(h: Pick<Household, "climate" | "area" | "grow" | "country"> | undefined | null): Place | null {
  if (!h?.climate) return null;
  return { climate: h.climate, country: h.country ?? null, hemisphere: (h.area?.lat ?? 1) < 0 ? -1 : 1, grow: h.grow ?? null };
}
