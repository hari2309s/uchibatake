"use client";

import { regionOf } from "@uchibatake/content";
import Link from "next/link";
import { BackBar } from "@/components/ui/bars";
import { ButtonLink } from "@/components/ui/button";
import { MonthBand } from "@/components/ui/month-band";
import { Hitokoto } from "@/components/ui/notes";
import { PageLoader } from "@/components/ui/page-loader";
import { useHousehold, usePlantings, useSettings, useSpaces } from "@/lib/data/hooks";
import { deg } from "@uchibatake/core/forecast";
import { FACING_WORDS, isIndoors } from "@uchibatake/core/space-words";
import { familyCrops, hasShelter, yearPlan } from "@uchibatake/core/microclimate";
import { placeOf } from "@/lib/place-climate";
import { useToday } from "@/lib/use-today";
import { Climate, MONTH_NAMES, climateKind, cropNames, joinPlans } from "./shared";

/** MC01 Grow all year (for one space, or the whole field from Profile); MC13 / MC14 in cold and hot places. */
export function GrowAllYear({ spaceId }: { spaceId?: string }) {
  const household = useHousehold();
  const spaces = useSpaces();
  const plantings = usePlantings();
  const settings = useSettings();
  const today = useToday();
  if (!household || !spaces || !plantings || !today) return <PageLoader back={{ href: spaceId ? `/spaces/${spaceId}` : "/profile", label: "Back" }} />;
  // A link to a space that's gone: back to Spaces (never the whole field dressed up as that space).
  if (spaceId && !spaces.some((s) => s.id === spaceId)) return <BackBar href="/spaces" label="Spaces" />;
  const place = placeOf(household);
  const region = regionOf(household.country);
  const space = spaceId ? spaces.find((s) => s.id === spaceId) : undefined;
  const scope = space ? [space] : spaces;
  const plan = joinPlans(scope.map((s) => yearPlan(s, plantings, place, region)));
  const now = Number(today.slice(5, 7)) - 1;
  // Nothing planted here yet: the band shows what could grow, rather than a year of dashes.
  const nothingYet = !scope.some((s) => familyCrops(s, plantings).length);
  const band = nothingYet ? plan.eat.map((m) => m.length > 0) : plan.sheltered;
  // "The gap is midsummer" only where midsummer really is the empty stretch here (otherwise the band would say otherwise).
  const hotGap = place?.grow ? !band[place.grow.meanMax.indexOf(Math.max(...place.grow.meanMax))] : false;
  const climate = climateKind(place);
  const kind: Climate = climate === "hot" && !hotGap ? "mild" : climate;
  const sheltered = scope.some(hasShelter);
  const units = settings?.units;
  const coldMonth = place?.grow ? place.grow.meanMin.indexOf(Math.min(...place.grow.meanMin)) : 0;
  const hotMonth = place?.grow ? place.grow.meanMax.indexOf(Math.max(...place.grow.meanMax)) : 7;
  const back = space ? { href: `/spaces/${space.id}`, label: space.name } : { href: "/profile", label: "Profile" };
  const setupHref = `/grow/setup${space ? `?space=${encodeURIComponent(space.id)}` : ""}`;
  const southBalcony = scope.find((s) => s.type === "balcony" && s.facing && ["S", "SE", "SW"].includes(s.facing));
  const nowLine = band[now] ? `Now: ${MONTH_NAMES[now]}. ${cropNames(plan.eat[now]).replace(/^./, (c) => c.toUpperCase())} to pick.` : `Now: ${MONTH_NAMES[now]}, the field is going quiet.`;

  const heading =
    kind === "cold"
      ? { title: "A long, hard winter here", line: `Nights near ${deg(place!.grow!.meanMin[coldMonth], units)} in ${MONTH_NAMES[coldMonth]}. Shelter adds weeks at each end, but deep winter rests.` }
      : kind === "hot"
        ? { title: "Here, the gap is midsummer", line: `Winter is mild. In ${MONTH_NAMES[hotMonth]}, days reach about ${deg(place!.grow!.meanMax[hotMonth], units)} and pots dry quickly.` }
        : { title: "A little shelter turns a short season into a long one.", line: nothingYet ? "This is what could grow here. The dashed months are when little grows." : "This is your field's year as it is now. The dashed months are when little grows here." };
  const tip =
    kind === "cold"
      ? "In the darkest weeks, grow pea shoots and herbs on a sunny windowsill instead."
      : kind === "hot"
        ? "Shade cloth is a loose net that softens strong sun. Hang it above the plants, not on them."
        : southBalcony
          ? `An old window over a box on your ${FACING_WORDS[southBalcony.facing!].toLowerCase()} balcony could keep salad leaves going through winter.`
          : "A cloche or a row of fleece over winter salads keeps them going through the cold months.";

  return (
    <div className="pb-10">
      <BackBar href={back.href} label={back.label} />
      <div className="flex flex-col gap-3 px-8 pt-4">
        <span className="rise text-[15px] uppercase tracking-[.16em] text-ink-soft">Grow all year</span>
        <h1 className="rise font-mincho text-[32px] font-normal leading-[1.25]" style={{ "--i": 1 } as React.CSSProperties}>
          {heading.title}
        </h1>
        <p className="rise text-[17px] leading-[1.6] text-ink-body" style={{ "--i": 2 } as React.CSSProperties}>
          {heading.line}
        </p>
      </div>
      <div className="px-8 pt-8">
        <MonthBand outside={band} now={now} />
        <p className="rise pt-3 text-[16px] text-ink-soft" style={{ "--i": 4 } as React.CSSProperties}>
          {nowLine}
        </p>
      </div>
      {space && !hasShelter(space) && !isIndoors(space) ? (
        // MC12: no shelter yet.
        <p className="rise px-8 pt-6 text-[17px] leading-[1.6] text-ink-body" style={{ "--i": 5 } as React.CSSProperties}>
          No shelter here yet. Most gardens can take a cloche or a row of fleece. It&apos;s a small start.
        </p>
      ) : null}
      <Hitokoto className="rise mx-8 mt-7">{tip}</Hitokoto>
      <div className="rise flex flex-col items-center gap-2.5 px-8 pt-9" style={{ "--i": 6 } as React.CSSProperties}>
        {sheltered && space ? <ButtonLink href={`/spaces/${space.id}/sheltered`}>Your year, sheltered</ButtonLink> : null}
        <ButtonLink href={setupHref} variant={sheltered && space ? "outline" : "primary"}>
          {kind === "hot" ? "Find a cooler corner" : sheltered ? "Change the shelter" : "Set up a warm spot"}
        </ButtonLink>
        <Link href={`/sensors/new${space ? `?space=${encodeURIComponent(space.id)}` : ""}`} className="tap inline-flex min-h-11 items-center text-[16px] text-ink-soft underline underline-offset-4">
          Add a sensor
        </Link>
      </div>
    </div>
  );
}
