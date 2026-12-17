import { type Place } from "@uchibatake/content";
import { useHousehold } from "./data/hooks";
import { placeOf } from "@uchibatake/core/place-of";

export { placeOf };

export function usePlace(): Place | null {
  return placeOf(useHousehold());
}
