"use client";

import { CheckWater, FishHome, SettleWater } from "@/components/fish/care";
import { FishCare, FishEnd, FishFeed, FishHarvest } from "@/components/fish/daily";

import { GrowAllYear } from "@/components/grow/grow-all-year";
import { ShelteredYear } from "@/components/grow/sheltered-year";
import { WinterSalads } from "@/components/grow/winter-salads";
import { Fragment, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { PageLoader } from "@/components/ui/page-loader";
import { JournalEntryView } from "./journal-entry";
import { NoticeView } from "./notice";
import { PlantDetail } from "./plant";
import { SpaceDetail } from "./space";
import { TaskDetail } from "./task";
import { GrowGuide, HowTo } from "./grow-guide";
import { StartPlant } from "./start-plant";
import { Timeline } from "./timeline";
import { KidJobs } from "./kid";
import { PlantLost, SeasonEnd } from "./endings";
import { FeedRack } from "./space-kinds";
import { CheckPlant } from "./check";
import { RecipeView } from "./recipe";

/**
 * An id from the address, as it was saved. Ids can hold characters the address encodes (a space made in
 * onboarding is "<field>:space:balcony", and ":" arrives as "%3A"), so they're decoded before lookup.
 */
const fromUrl = (v: string) => {
  try {
    return decodeURIComponent(v);
  } catch {
    return v; // not valid encoding: use it as it is
  }
};

const noop = () => () => {};

/**
 * Each of these screens is one static page for every id (/plants/<id> is served /plants/item, see
 * next.config.ts), so it opens offline for any plant, space or page. The id is read from the address in
 * the browser, after hydration (the prerendered page doesn't know it): until then, the usual loader.
 */
function useSegments(...at: number[]): string[] | null {
  const path = usePathname();
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  if (!mounted || !path) return null;
  const parts = path.split("/");
  const out = at.map((i) => parts[i]);
  return out.every(Boolean) ? out.map(fromUrl) : null;
}

/**
 * Renders the screen with the id at that place in the address ("/plants/<id>/check": 2). Keyed by the id:
 * going from one plant to another is the same page now, but each gets a fresh screen (no drawer left open).
 */
function withId(at: number, render: (id: string) => React.ReactNode) {
  return function Route() {
    const ids = useSegments(at);
    return ids ? <Fragment key={ids[0]}>{render(ids[0])}</Fragment> : <PageLoader />;
  };
}

export const SpaceRoute = withId(2, (id) => <SpaceDetail id={id} />);
export const PlantRoute = withId(2, (id) => <PlantDetail id={id} />);
export const JournalEntryRoute = withId(2, (id) => <JournalEntryView id={id} />);
export const NoticeRoute = withId(2, (id) => <NoticeView id={id} />);
export const TaskRoute = withId(2, (id) => <TaskDetail id={id} />);
export const GrowGuideRoute = withId(2, (id) => <GrowGuide id={id} />);
export function HowToRoute() {
  const ids = useSegments(2, 4); // /crops/<id>/how-to/<slug>
  return ids ? <HowTo key={ids.join("/")} id={ids[0]} slug={ids[1]} /> : <PageLoader />;
}
export function StartRoute({ step }: { step: "start" | "where" | "steps" }) {
  const ids = useSegments(2); // /add/<crop>/<step>
  return ids ? <StartPlant key={ids[0]} cropId={ids[0]} step={step} /> : <PageLoader />;
}
export const EditPlantRoute = withId(2, (id) => <PlantDetail id={id} editing />);
export const TimelineRoute = withId(2, (id) => <Timeline id={id} />);
export const JournalEditRoute = withId(2, (id) => <JournalEntryView id={id} editing />);
export const KidRoute = withId(2, (id) => <KidJobs memberId={id} />);
export const LostRoute = withId(2, (id) => <PlantLost id={id} />);
export const SeasonEndRoute = withId(2, (id) => <SeasonEnd id={id} />);
export const FeedRoute = withId(2, (id) => <FeedRack id={id} />);
export const CheckRoute = withId(2, (id) => <CheckPlant id={id} />);
export const RecipeRoute = withId(2, (id) => <RecipeView id={id} />);
export const GrowSpaceRoute = withId(2, (id) => <GrowAllYear spaceId={id} />);
export const ShelteredRoute = withId(2, (id) => <ShelteredYear spaceId={id} />);
export const WinterSaladsRoute = withId(2, (id) => <WinterSalads spaceId={id} />);
export const SettleRoute = withId(2, (id) => <SettleWater id={id} />);
export const WaterCheckRoute = withId(2, (id) => <CheckWater id={id} />);
export const FishHomeRoute = withId(2, (id) => <FishHome id={id} />);
export const FishFeedRoute = withId(2, (id) => <FishFeed id={id} />);
export const FishCareRoute = withId(2, (id) => <FishCare id={id} />);
export const FishEndRoute = withId(2, (id) => <FishEnd id={id} />);
export const FishHarvestRoute = withId(2, (id) => <FishHarvest id={id} />);
