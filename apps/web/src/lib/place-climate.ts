import { regionOf, type Place, type Region } from "@uchibatake/content";
import { useHousehold } from "./data/hooks";
import { placeOf } from "@uchibatake/core/place-of";

export { placeOf };

export function usePlace(): Place | null {
  return placeOf(useHousehold());
}

export function useRegion(): Region | null {
  return regionOf(useHousehold()?.country);
}
