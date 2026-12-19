"use client";

import { cropById, keepingTip, regionOf, sourceBy, SEASON_TABLES, seasonFor } from "@uchibatake/content";
import { addDays, formatDay } from "@uchibatake/core/dates";
import { cardSeen, fieldFor, fromRecipeLine, growCard, growsWell, isOpen, listView, lotsSnoozed, matchCrop, moreComing, newRows, parseList, pickedLots, plentyCount, plentyMatch, plentyNow, type CardSeen, type FieldMatch, type GrowCard, type ListView } from "@uchibatake/core/kitchen";
import { onSpaceWords } from "@uchibatake/core/space-words";
import type { Household, ListItem, Member, Task } from "@uchibatake/core/types";
import { useLiveQuery } from "dexie-react-hooks";
import { capitalise, listWords, numberWord } from "@uchibatake/core/words";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { HarvestSheet } from "@/components/screens/harvest-sheet";
import { Avatar } from "@/components/ui/avatar";
import { BackBar } from "@/components/ui/bars";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyScene } from "@/components/ui/empty-state";
import { PageLoader } from "@/components/ui/page-loader";
import { recipesWith } from "@/components/screens/recipe";
import { Hitokoto, Mottainai } from "@/components/ui/notes";
import { Sheet } from "@/components/ui/sheet";
import { StatusNote } from "@/components/ui/status-note";
import { useHarvests, useHousehold, useListItems, useListLocked, useMembers, useMeta, useMetaOrNull, usePlantings, useSettings, useSpaces } from "@/lib/data/hooks";
import { addToList, doneShopping, endPlenty, followsJob, giveToChild, keepBuying, markPlenty, noteAsked, notForUs, pickedInstead, remindToGrow, removeItem, setBought, setPlentyCount, settleChildJobs } from "@/lib/data/list";
import { meOf } from "@/lib/data/me";
import { live } from "@/lib/data/repo";
import { useData } from "@/lib/data/provider";
import { SHARING_KEY, type Sharing } from "@/lib/data/share";
import { placeOf } from "@/lib/place-climate";
import { useToday } from "@/lib/use-today";
import { BrushStrike, ClothBag, Colander, Scissors } from "./drawings";

/*
 * The kitchen list (Kitchen canvas K01–K03, K07, K08): a family shopping list that knows what's
 * growing at home. Rows are the family's, shared like the field and sealed for the server
 * (lib/data/sync.ts). No shops, prices or ads anywhere in it.
 */

const PASTE_KEY = "uchibatake-list-paste";

/** "Thu 17 Dec · Late autumn · first frosts" (the local season leads; none: the day alone). */
function dayLine(household: Household, today: string): string {
  const table = (household.season_table ? SEASON_TABLES[household.season_table] : undefined) ?? household.seasons ?? undefined;
  const day = formatDay(today, { weekday: "short", day: "numeric", month: "short" }).replace(",", "");
  return table ? `${day} · ${seasonFor(table, today.slice(5)).label}` : day;
}

/** Late autumn and winter hang the colander; spring and summer, the cloth bag (K07). */
function coldSeason(household: Household, today: string): boolean {
  const table = (household.season_table ? SEASON_TABLES[household.season_table] : undefined) ?? household.seasons ?? undefined;
  return !!table && /autumn|winter/i.test(seasonFor(table, today.slice(5)).season.name);
}

const onSpace = onSpaceWords;

/** "about a week", for a crop nearly ready (within 10 days). */
const soonWords = (days: number) => (days <= 2 ? "a day or two" : days <= 5 ? "a few days" : "about a week");

const itemName = (i: ListItem) => i.name;

/** Who added it: their initial in a thin ring (K01). */
function Initial({ member }: { member: Member | undefined }) {
  if (!member) return null;
  return (
    <span aria-label={`Added by ${member.name}`} role="img" className="ml-auto grid h-7 w-7 flex-none place-items-center rounded-full border border-ink-soft font-mincho text-[15px] leading-none text-ink-soft">
      {member.name.charAt(0).toUpperCase()}
    </span>
  );
}

/** The vermilion dot of a field item, in the left margin. */
const Dot = ({ className = "top-[21px]" }: { className?: string }) => <span role="img" aria-label="from your field" className={`absolute -left-6 h-[9px] w-[9px] rounded-full bg-shu ${className}`} />;

function Qty({ qty }: { qty: string | null }) {
  return qty ? <span className="text-[16px] text-ink-soft"> · {qty}</span> : null;
}

/** A phone without the family's key can't read their list (lib/data/sync.ts): it says so, calmly, wherever the list would be. */
function Locked({ back, title, line }: { back: { href: string; label: string }; title: string; line?: string }) {
  return (
    <div className="pb-10">
      <BackBar href={back.href} label={back.label} />
      <div className="rise px-8 pt-3">
        {line ? <p className="text-[16px] text-ink-soft">{line}</p> : null}
        <h1 className="pt-1.5 font-mincho text-[32px] font-normal leading-[1.2]">{title}</h1>
        <p className="pt-6 body-copy">Your family&apos;s list is on their phones, sealed with the family&apos;s key. To see it here, bring the key from a phone that shows the list.</p>
        <ButtonLink href="/list/key" variant="outline" className="mt-7 w-full">
          Bring the family&apos;s key
        </ButtonLink>
      </div>
    </div>
  );
}

/** The list, as K01 groups it, with what it needs around it (Home counts from it too). */
export function useList() {
  const items = useListItems();
  const plantings = usePlantings();
  const spaces = useSpaces();
  const household = useHousehold();
  const members = useMembers();
  const today = useToday();
  const locked = useListLocked();
  const harvests = useHarvests();
  const settings = useSettings();
  if (!items || !plantings || !spaces || !household || !members || !today || locked === undefined || !harvests || !settings) return null;
  // Picked from in the last 60 days: in its picking season, it's ready (core/kitchen.ts fieldFor).
  const since = addDays(today, -60);
  const picked = new Set(harvests.filter((h) => h.picked_on >= since && h.planting_id).map((h) => h.planting_id!));
  const place = placeOf(household);
  // K09: with "Move field items automatically" off, a ready item stays with the shop things (with a soft line).
  const view: ListView = listView(items, plantings, spaces, today, place, settings.kitchenMove, picked);
  const field = (cropId: string | null) => fieldFor(cropId, plantings, spaces, today, place, picked);
  return { items, view, field, plantings, spaces, harvests, household, place, settings, members, today, locked, who: (id: string | null) => members.find((m) => m.id === id) };
}

type ListData = NonNullable<ReturnType<typeof useList>>;

const NO_JOBS = new Map<string, Task>();

/** The open picking jobs (K10) given from these list items, by task id. */
function useChildJobs(items: ListItem[] | undefined): Map<string, Task> {
  const { db } = useData();
  const ids = (items ?? []).filter((i) => isOpen(i) && i.task_id).map((i) => i.task_id!).join();
  return (
    useLiveQuery(
      async () => {
        if (!ids) return NO_JOBS;
        const tasks = await db.tasks.bulkGet(ids.split(","));
        // Skipped: the item is free to give again.
        return new Map(tasks.filter((t): t is Task => !!t && !t.done_at && !t.deleted_at && !t.skipped_at).map((t) => [t.id, t]));
      },
      [db, ids],
      NO_JOBS
    ) ?? NO_JOBS
  );
}

/** When any job linked to an unbought item changes (済, or taken back on another phone): settle follows it (K10). */
function useJobStamps(items: ListItem[] | undefined, today: string | undefined): string {
  const { db } = useData();
  const ids = today ? [...new Set((items ?? []).filter((i) => followsJob(i, today)).map((i) => i.task_id!))].join() : "";
  return (
    useLiveQuery(
      async () => (ids ? (await db.tasks.bulkGet(ids.split(","))).map((t) => (t ? `${t.id}:${t.updated_at}` : "")).join() : ""),
      [db, ids],
      ""
    ) ?? ""
  );
}

/** K05's way in, on a growing plant's page: "We have lots of these" (gone while the mark is on, or the list is locked). */
export function LotsOfThese({ cropId, name, className }: { cropId: string; name: string; className?: string }) {
  const { db, householdId, session } = useData();
  const router = useRouter();
  const items = useListItems();
  const members = useMembers();
  const locked = useListLocked();
  const today = useToday();
  const busy = useRef(false);
  const [failed, setFailed] = useState(false);
  if (!items || !members || locked !== false || !today || plentyNow(items, today).some((i) => i.crop_id === cropId)) return null;
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        if (busy.current) return;
        busy.current = true;
        try {
          await markPlenty(db, householdId, cropId, name, meOf(members, session)?.id ?? null, today);
          router.push("/list");
        } catch {
          setFailed(true);
        } finally {
          busy.current = false;
        }
      }}
    >
      {failed ? "That didn't go through. Try again." : "We have lots of these"}
    </button>
  );
}

/** K05: the counts offered for "About how many are ready?" (each a number we write as a word). */
const PLENTY_COUNTS = [3, 6, 9, 12];

/**
 * K05 Lots of one thing: when someone has said the field has lots of a crop this week, the list turns
 * around. The crop leaves the shop list (core/kitchen.ts listView); two of the family's recipes that
 * use it, a mottainai line (the crop's own freezing tip with its source, or else one of the recipes'
 * lines), and a message for a neighbour they send themselves.
 * Never a count of what might go to waste.
 */
function Plenty({ l, mark }: { l: ListData; mark: ListItem }) {
  const { db } = useData();
  const [note, setNote] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const crop = mark.crop_id ? cropById(mark.crop_id) : undefined;
  const match = mark.crop_id ? plentyMatch(mark.crop_id, l.plantings, l.spaces) : null;
  if (!crop || !match) return null;
  const name = crop.name.toLowerCase();
  const moved = l.view.field.some((x) => x.item.crop_id === crop.id);
  // "About six are ready …, with more coming." The count is the family's own word, asked only for crops
  // picked one by one; "more coming" only where the crop's sources say picking brings more, in its season.
  const counted = !!crop.countedOneByOne;
  const count = counted ? plentyCount(l.items, crop.id, l.today) : null;
  const more = moreComing(crop.id, l.plantings, l.spaces, l.today, l.place);
  const ready = `${count ? `About ${numberWord(count)} are ready` : "Ready"} ${onSpace(match.space)}${more ? ", with more coming" : ""}.`;
  // Counted ones are "them"; a crop's name alone may not be ("kale"), so no pronoun there.
  const offList = moved ? (count ? " We've taken them off the shop list." : " Off the shop list this week.") : "";
  const askCount = counted && (!count || changing);
  const saveCount = async (n: number) => {
    setNote(null);
    // The same count again: just closes the choice.
    if (n === count) return setChanging(false);
    try {
      await setPlentyCount(db, l.items, crop.id, l.today, n);
      setChanging(false);
    } catch {
      setNote("That didn't save. Try again.");
    }
  };
  const recipes = recipesWith(crop.id, l.household.diet, regionOf(l.household.country));
  // What they can't eat this week: the crop's own freezing tip (content/use-it-up.ts, from NCHFP), with
  // its source named; otherwise a recipe's own もったいない line; otherwise nothing.
  const kept = keepingTip(crop.id);
  const tip = kept?.tip ?? recipes.find((r) => r.mottainai)?.mottainai;
  const cropWords = (ids: string[]) => listWords(ids.map((id) => cropById(id)?.name.toLowerCase() ?? id));
  const give = async () => {
    const text = `We have more ${name} than we can eat this week. Would you like some?`;
    setNote(null);
    if (navigator.share) {
      try {
        await navigator.share({ text });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return; // closed without sending
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setNote("The message is copied. Send it however you like.");
    } catch {
      setNote(`This phone couldn't copy it. You could write: "${text}"`);
    }
  };

  return (
    <section aria-label={`Plenty of ${name}`} className="k-settle px-8 pt-6">
      <h2 className="font-mincho text-[24px] font-normal leading-[1.35]">Plenty of {name} this week.</h2>
      <p className="pt-1.5 body-copy">
        {ready}
        {offList}
      </p>
      {askCount ? (
        <div role="group" aria-label="About how many are ready?" className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-2">
          <span className="pr-1 text-[16px] text-ink-soft">About how many?</span>
          {PLENTY_COUNTS.map((n) => (
            <button key={n} type="button" aria-pressed={count === n} onClick={() => void saveCount(n)} className="tap inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-rule px-3 text-[16px] aria-pressed:border-ink">
              {n}
            </button>
          ))}
        </div>
      ) : count ? (
        <button type="button" onClick={() => setChanging(true)} className="tap inline-flex min-h-11 items-center px-0.5 text-[16px] text-ink-soft underline underline-offset-4">
          Change how many
        </button>
      ) : null}
      {recipes.length ? (
        <>
          <h3 className="pt-5 text-[15px] font-normal uppercase tracking-[.16em] text-ink-soft">{recipes.length === 1 ? "A way to use it" : "Two ways to use it"}</h3>
          <ul className="pt-1">
            {recipes.map((r) => {
              const field = r.field.map((f) => f.crop);
              const shop = r.shop.map((s) => fromRecipeLine(s).name.toLowerCase());
              return (
                <li key={r.id} className="border-b border-rule">
                  <Link href={`/recipes/${r.id}`} className="tap flex flex-col gap-1 py-3">
                    <span className="font-mincho text-[20px]">{r.name}</span>
                    <span className="text-[16px] leading-normal text-ink-soft">
                      Field: {cropWords(field)}.{shop.length ? ` Shop: ${listWords(shop)}.` : ""}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
      {tip ? (
        <Mottainai className="mt-5">
          {tip}
          {kept ? (
            <a href={kept.source.url} target="_blank" rel="noreferrer" className="tap mt-1 flex min-h-11 items-center text-[15px] text-ink-soft underline underline-offset-4">
              From the {sourceBy(kept.source)}
            </a>
          ) : null}
        </Mottainai>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-5">
        <Button variant="outline" onClick={give}>
          Give some to a neighbour
        </Button>
        <button type="button" onClick={() => void endPlenty(db, l.items, crop.id, l.today)} className="tap inline-flex min-h-11 items-center px-1.5 text-[16px] underline underline-offset-4">
          Not so many now
        </button>
      </div>
      <StatusNote>{note}</StatusNote>
    </section>
  );
}

/** Before "Not this week" was shared (lotsSnoozed): this phone's own answers, the day by crop; read, never written. */
const LOTS_ASKED_KEY = "kitchen-lots-asked";
type LotsAsked = Record<string, string>;

/**
 * K05 from the harvest log: a crop picked far more this week than in a usual week of picking it
 * (core/kitchen.ts pickedLots) gets a quiet "Lots of these?". Yes is the family's own plenty mark, as
 * from the plant's page; the log never marks it by itself. Not while the list waits for its key.
 */
function LotsAsk({ l, by }: { l: ListData; by: string | null }) {
  const { db, householdId } = useData();
  const asked = useMetaOrNull<LotsAsked>(LOTS_ASKED_KEY);
  const busy = useRef(false);
  // Answered here: gone at once, before the list's rows catch up (a second tap would mark it twice).
  const [answered, setAnswered] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  // The whole log is read: only when what it reads from changes, not on every keystroke in the add box.
  const lots = useMemo(() => pickedLots(l.harvests, l.plantings, l.items, l.today), [l.harvests, l.plantings, l.items, l.today]);
  if (l.locked || asked === undefined) return null;
  // The first a card can show: a catalogue crop still growing here, not put off this week (on any family phone).
  const snoozed = (cropId: string) => lotsSnoozed(l.items, cropId, l.today) || (!!asked?.[cropId] && addDays(asked[cropId], 7) > l.today);
  const ask = lots.find((x) => !answered.includes(x.cropId) && !snoozed(x.cropId) && cropById(x.cropId) && plentyMatch(x.cropId, l.plantings, l.spaces));
  const crop = ask ? cropById(ask.cropId) : undefined;
  if (!crop) return null;
  const name = crop.name.toLowerCase();
  const answer = async (f: () => Promise<unknown>) => {
    if (busy.current) return;
    busy.current = true;
    setFailed(false);
    try {
      await f();
      setAnswered((a) => [...a, crop.id]);
    } catch {
      setFailed(true);
    } finally {
      busy.current = false;
    }
  };

  return (
    <section aria-label={`Lots of ${name}?`} className="k-ink-rise px-8 pt-6">
      <p className="body-copy">You&apos;ve picked more {name} this week than in most weeks. Lots of these?</p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-3">
        <Button variant="outline" onClick={() => answer(() => markPlenty(db, householdId, crop.id, crop.name, by, l.today))}>
          Yes, lots this week
        </Button>
        <button type="button" onClick={() => answer(() => noteAsked(db, householdId, "lots", crop.id, crop.name, by, l.today))} className="tap inline-flex min-h-11 items-center px-1.5 text-[16px] underline underline-offset-4">
          Not this week
        </button>
      </div>
      <StatusNote>{failed ? "That didn't go through. Try again." : null}</StatusNote>
    </section>
  );
}

/** Before the K04 card's showing was shared (cardSeen): this phone's last card; read when the family has none, never written. */
const CARD_KEY = "kitchen-card";

const START_NOW: Record<GrowCard["how"], string> = {
  sowIndoors: "Now is a good time to sow seeds indoors.",
  sow: "Now is a good time to sow seeds.",
  plantOut: "Now is a good time to plant young plants out.",
  scraps: "Now is a good time to regrow some from kitchen scraps.",
};

/**
 * K04 Something you could grow: one card at most, for a crop the family keeps buying that fits one
 * of their spaces (core/kitchen.ts growCard). It rises once the list has been still for two seconds,
 * never while they're typing; a new crop's card comes at most once a week, on any family phone. Every line
 * is worked out from the list, the spaces and the crop notes: nothing is written by a model.
 */
function GrowSuggestion({ l, by }: { l: ListData; by: string | null }) {
  const { db, householdId } = useData();
  const own = useMetaOrNull<CardSeen>(CARD_KEY);
  const family = cardSeen(l.items);
  // The newer of the family's and this phone's own (from before it was shared).
  const seen = own === undefined ? undefined : !own || (family && family.on >= own.on) ? family : own;
  const [still, setStill] = useState<string | null>(null);
  // The crop whose showing was just noted: a render before the row arrives never notes it twice.
  const noted = useRef<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  // The list as typed and ticked: what it asked (its own rows) never restarts the wait.
  const sig = l.items.filter((i) => i.kind !== "asked").map((i) => `${i.id}:${i.updated_at}`).join();
  useEffect(() => {
    const t = setTimeout(() => setStill(sig), 2000);
    return () => clearTimeout(t);
  }, [sig]);
  const card = l.settings.kitchenSuggest ? growCard(l.items, l.plantings, l.spaces, l.today, l.place) : null;
  // The same crop's card stays until it's answered (then rests 60 days); another crop's waits a week.
  const allowed = !!card && seen !== undefined && (!seen || (seen.crop === card.cropId ? !seen.done || addDays(seen.on, 60) <= l.today : addDays(seen.on, 7) <= l.today));
  const show = allowed && still === sig ? card : null;
  // A showing the family's rows don't know yet (even one this phone's own note knew): noted for every phone.
  const freshCrop = show && (!family || family.crop !== show.cropId || family.done) ? show.cropId : null;
  useEffect(() => {
    if (!freshCrop) {
      noted.current = null;
      return;
    }
    if (noted.current === freshCrop) return;
    noted.current = freshCrop;
    void noteAsked(db, householdId, "grow", freshCrop, cropById(freshCrop)?.name ?? freshCrop, by, l.today).catch(() => {
      // Tried again in a moment.
      noted.current = null;
      setTimeout(() => setRetry((n) => n + 1), 5000);
    });
  }, [freshCrop, db, householdId, by, l.today, retry]);
  if (!show) return null;

  const crop = cropById(show.cropId)!;
  const name = crop.name.toLowerCase();
  // Where it grows well: from the crop's sources and the light the family gave that spot; unknown, unsaid.
  const well = growsWell(crop, show.space);
  const month = (day: string) => formatDay(day, { month: "long" });
  // Answered: the rest counts from today.
  const answered = () => noteAsked(db, householdId, "grow-done", show.cropId, crop.name, by, l.today);
  const act = async (f: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try {
      await f();
      await answered();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="k-ink-rise px-8 pt-7">
      <Hitokoto title={crop.name}>
        <p>
          {show.now ? `You've added ${name} ${show.count} times since ${month(show.since)}.` : `You buy ${name} often.`} {capitalise(name)} would fit {onSpace(show.space)}.{" "}
          {well ? `${well} ` : null}
          {show.now ? START_NOW[show.how] : `The time to start is ${month(show.from!)}.`}
        </p>
        <p className="pt-1.5 text-[15px] text-ink-soft">From our crop notes, with sources.</p>
      </Hitokoto>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 pl-[17.5px]">
        {show.now ? (
          <ButtonLink href={`/crops/${show.cropId}?space=${show.space.id}`} variant="accent" onClick={() => void answered()}>
            See how to grow it
          </ButtonLink>
        ) : (
          <Button variant="accent" disabled={busy} onClick={() => act(() => remindToGrow(db, householdId, `Start ${name} ${onSpace(show.space)}`, show.from!))}>
            Remind us in {month(show.from!)}
          </Button>
        )}
        <button type="button" disabled={busy} onClick={() => act(() => notForUs(db, householdId, show.cropId, crop.name, by, l.today))} className="tap inline-flex min-h-11 items-center px-1.5 text-[16px] font-medium underline underline-offset-4">
          Not for us
        </button>
      </div>
    </div>
  );
}

/** K01 Kitchen list; K07 when there's nothing to buy; a calm locked note on a phone without the family's key. */
export function KitchenList() {
  const { db, householdId, session } = useData();
  const router = useRouter();
  const l = useList();
  const [text, setText] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [open, setOpen] = useState<ListItem | null>(null);
  const [picking, setPicking] = useState<{ item: ListItem; match: FieldMatch } | null>(null);
  const [giving, setGiving] = useState<{ item: ListItem; match: FieldMatch } | null>(null);
  const adding = useRef(false);
  const jobs = useChildJobs(l?.items);
  const stamps = useJobStamps(l?.items, l?.today);
  // A child stamped their picking job 済, or it was taken back (perhaps on another phone): its item follows (K10).
  useEffect(() => {
    if (l?.today) void settleChildJobs(db, l.today).catch(() => undefined);
  }, [db, l?.items, l?.today, jobs, stamps]);
  if (!l) return <PageLoader back={{ href: "/", label: "Home" }} />;
  const { view, household, today, members, who } = l;
  const me = meOf(members, session);
  const children = members.filter((m) => m.kind === "child");
  const give = async (item: ListItem, match: FieldMatch, child: Member) => {
    setGiving(null);
    // One at a time: a second tap before the job is written would give it twice.
    if (adding.current) return;
    adding.current = true;
    try {
      await giveToChild(db, item, match, child, me ?? null, today);
      setNote(null);
    } catch {
      setNote("That job didn't go through. Try again.");
    } finally {
      adding.current = false;
    }
  };
  // Only marks it can show: a catalogue crop still growing here (an ended one's mark just waits out its week).
  const plenty = plentyNow(l.items, today).filter((m) => cropById(m.crop_id!) && plentyMatch(m.crop_id!, l.plantings, l.spaces));
  const empty = !view.shop.length && !view.field.length && !view.bag.length && !plenty.length;

  if (l.locked) return <Locked back={{ href: "/", label: "Home" }} title="Kitchen list" line={dayLine(household, today)} />;

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    // One at a time: a second Enter before the first is written would add it twice.
    if (adding.current) return;
    const parsed = parseList(text);
    if (!parsed.length) return;
    adding.current = true;
    try {
      const { add: fresh, already } = newRows(parsed, await live(db.list_items));
      await addToList(db, householdId, fresh, me?.id ?? null, today);
      setText("");
      setNote(already.length ? `${listWords(already)} ${already.length === 1 ? "is" : "are"} already on the list.` : null);
    } catch {
      setNote("That didn't go on the list. Try again.");
    } finally {
      adding.current = false;
    }
  };

  // Something ready in the field this week, for K07's line.
  const readyNow = (() => {
    for (const p of l.plantings) {
      if (!p.crop_id || !cropById(p.crop_id)) continue;
      const match = l.field(p.crop_id);
      if (match?.readyInDays === 0) return `The ${cropById(p.crop_id)!.name.toLowerCase()} is ready ${onSpace(match.space)}.`;
    }
    return null;
  })();

  if (empty)
    return (
      // Exactly the room the frame leaves (main is flex-1), not a guess at it, so it never scrolls: the heading,
      // the line and the button keep their size, and the drawing takes what's left (globals.css .fit-room).
      <div className="relative flex flex-1 flex-col">
        <BackBar href="/" label="Home" />
        <div className="rise px-8 pt-3">
          <p className="text-[16px] text-ink-soft">{dayLine(household, today)}</p>
          <h1 className="pt-1.5 font-mincho text-[32px] font-normal leading-[1.2]">Kitchen list</h1>
        </div>
        {/* Centred, as every empty view is (ui/empty-state EmptyScene); drawn in as the screen appears. */}
        <div className="flex min-h-0 flex-1 flex-col px-8 py-5">
          <EmptyScene
            fill
            picture={
              <div className="fit-room w-full flex-1 text-ink" style={{ "--fit-max": coldSeason(household, today) ? "171px" : "152px" } as React.CSSProperties}>
                <div>{coldSeason(household, today) ? <Colander height="100%" draw /> : <ClothBag height="100%" draw />}</div>
              </div>
            }
            line={readyNow ? `Nothing to buy. ${readyNow}` : "Nothing to buy."}
            lineClassName="max-w-[300px] text-[22px] leading-normal"
          />
        </div>
        {/* Nothing to buy, but a big week of picking: still asked (K05). */}
        <LotsAsk l={l} by={me?.id ?? null} />
        <div className="rise px-8 pt-4" style={{ "--i": 3 } as React.CSSProperties}>
          <ButtonLink href="/list/add" variant="outline" className="w-full">
            Add to the list
          </ButtonLink>
        </div>
      </div>
    );

  return (
    <div className="relative pb-10">
      <BackBar href="/" label="Home" />
      <div className="pointer-events-none absolute right-6 top-[66px] text-ink">
        <Scissors />
      </div>
      <div className="rise px-8 pt-3">
        <p className="text-[16px] text-ink-soft">{dayLine(household, today)}</p>
        <h1 className="pt-1.5 font-mincho text-[32px] font-normal leading-[1.2]">Kitchen list</h1>
      </div>

      {plenty.map((mark) => (
        <Plenty key={mark.id} l={l} mark={mark} />
      ))}
      <LotsAsk l={l} by={me?.id ?? null} />

      {view.shop.length ? (
        <section aria-label="From the shop" className="rise px-8 pt-6" style={{ "--i": 1 } as React.CSSProperties}>
          <h2 className="font-mincho text-[22px] font-normal">From the shop</h2>
          <ul className="pt-1">
            {view.shop.map(({ item, soon }) => (
              <li key={item.id} className="border-b border-rule">
                <button type="button" onClick={() => setOpen(item)} className="tap flex min-h-[52px] w-full flex-wrap items-center gap-2.5 py-2 text-left text-[17px]">
                  <span>
                    {itemName(item)}
                    <Qty qty={item.qty} />
                  </span>
                  <Initial member={who(item.added_by)} />
                  {soon ? (
                    <span className="basis-full text-[16px] text-ink-soft">
                      {soon.readyInDays > 0 ? `${capitalise(item.name)} is nearly ready: ${soonWords(soon.readyInDays)} ${onSpace(soon.space)}.` : `${capitalise(item.name)} is ready ${onSpace(soon.space)}.`}
                    </span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <GrowSuggestion l={l} by={me?.id ?? null} />

      {view.field.length ? (
        <section aria-label="From your field this week" className="rise px-8 pt-6" style={{ "--i": 2 } as React.CSSProperties}>
          <h2 className="font-mincho text-[22px] font-normal">From your field this week</h2>
          <p className="text-[16px] text-ink-soft">On the list, and ready at home.</p>
          <ul className="pt-1">
            {view.field.map(({ item, match }) => (
              <li key={item.id} className="k-settle relative border-b border-rule pb-3 pt-2.5">
                <Dot />
                <p className="text-[17px]">
                  {itemName(item)}
                  <span className="text-[16px] text-ink-soft"> · {match.space?.name ?? "at home"}</span>
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <button type="button" onClick={() => setPicking({ item, match })} className="tap inline-flex min-h-11 items-center rounded-[2px] border border-ink px-3.5 text-[16px] font-medium">
                    Pick it instead
                  </button>
                  <button type="button" onClick={() => void keepBuying(db, item.id, today)} className="tap inline-flex min-h-11 items-center px-1.5 text-[16px] font-medium underline underline-offset-4">
                    Keep buying
                  </button>
                  {children.length && !jobs.get(item.task_id ?? "") ? (
                    <button type="button" onClick={() => (children.length === 1 ? void give(item, match, children[0]) : setGiving({ item, match }))} className="tap inline-flex min-h-11 items-center px-1.5 text-[16px] underline underline-offset-4">
                      {children.length === 1 ? `Give it to ${children[0].name}` : "Give it to a child"}
                    </button>
                  ) : null}
                </div>
                {jobs.get(item.task_id ?? "") ? <p className="pt-1.5 text-[16px] text-ink-soft">It&apos;s {who(jobs.get(item.task_id!)!.assignee_id)?.name ?? "a child"}&apos;s job.</p> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {view.bag.length ? (
        <p className="rise px-8 pt-6 text-[16px] text-ink-soft" style={{ "--i": 3 } as React.CSSProperties}>
          In the bag: {listWords(view.bag.map(itemName))}.
        </p>
      ) : null}

      <form onSubmit={add} className="rise px-8 pt-5" style={{ "--i": 3 } as React.CSSProperties}>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => {
            // A pasted list (more than one line) is tidied on its own screen (K02).
            const pasted = e.clipboardData.getData("text");
            if (!/\n/.test(pasted.trim())) return;
            e.preventDefault();
            // With what was already typed, so nothing is lost on the way.
            const el = e.currentTarget;
            const all = el.value.slice(0, el.selectionStart ?? el.value.length) + pasted + el.value.slice(el.selectionEnd ?? el.value.length);
            try {
              sessionStorage.setItem(PASTE_KEY, all);
            } catch {
              // Not kept: they can paste it again there.
            }
            router.push("/list/add");
          }}
          placeholder="Leeks, milk, rice…"
          aria-label="Add to the list"
          enterKeyHint="done"
          className="block min-h-[52px] w-full border-0 border-b-[1.5px] border-ink bg-transparent text-[17px] text-ink outline-none placeholder:text-ink-soft"
        />
        <StatusNote>{note}</StatusNote>
      </form>

      <div className="rise flex flex-wrap gap-x-6 px-8 pt-4" style={{ "--i": 4 } as React.CSSProperties}>
        <Link href="/list/shop" className="tap inline-flex min-h-11 items-center text-[16px] font-medium underline underline-offset-4">
          Go shopping
        </Link>
        <Link href="/list/add" className="tap inline-flex min-h-11 items-center text-[16px] underline underline-offset-4">
          Paste a list
        </Link>
        <Link href="/list/who" className="tap inline-flex min-h-11 items-center text-[16px] underline underline-offset-4">
          Who sees the list
        </Link>
      </div>

      <Sheet open={!!open} onClose={() => setOpen(null)} title={open ? open.name : ""}>
        {open ? (
          <div className="flex flex-col gap-3 px-8 pb-[34px] pt-3">
            {open.qty ? <p className="body-copy">{open.qty}</p> : null}
            {who(open.added_by) ? <p className="text-[16px] text-ink-soft">Added by {who(open.added_by)!.name}.</p> : null}
            <Button
              variant="outline"
              onClick={async () => {
                await removeItem(db, open.id);
                setOpen(null);
              }}
            >
              Take it off the list
            </Button>
          </div>
        ) : null}
      </Sheet>
      <Sheet open={!!giving} onClose={() => setGiving(null)} title={giving ? `Who picks the ${giving.item.name.toLowerCase()}?` : ""}>
        {giving ? (
          <div className="flex flex-col px-8 pb-[34px] pt-2">
            <p className="pb-2 text-[16px] text-ink-soft">It goes on their jobs for today.</p>
            {children.map((c) => (
              <button key={c.id} type="button" onClick={() => void give(giving.item, giving.match, c)} className="tap flex min-h-14 items-center gap-3 border-t border-rule text-left text-[17px] last:border-b">
                <Avatar mark={c.mark} size={32} />
                {c.name}
              </button>
            ))}
          </div>
        ) : null}
      </Sheet>
      {picking ? (
        <HarvestSheet
          planting={picking.match.planting}
          spaceName={picking.match.space?.name ?? ""}
          open
          onClose={() => setPicking(null)}
          onLogged={() => pickedInstead(db, picking.item.id, today)}
        />
      ) : null}
    </div>
  );
}

/** K02 Add to the list: one plain field; a paste is split, tidied, folded, and sorted into shop and field. */
export function AddToList() {
  const { db, householdId, session } = useData();
  const router = useRouter();
  const l = useList();
  // A list pasted on the list screen arrives here (read once; the screen shows a loader until then).
  const [text, setText] = useState(() => {
    try {
      return typeof sessionStorage === "undefined" ? "" : (sessionStorage.getItem(PASTE_KEY) ?? "");
    } catch {
      return "";
    }
  });
  const [busy, setBusy] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    try {
      sessionStorage.removeItem(PASTE_KEY);
    } catch {
      // Nothing to forget.
    }
  }, []);
  // The field grows with what's in it.
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);

  if (!l) return <PageLoader back={{ href: "/list", label: "Kitchen list" }} />;
  if (l.locked) return <Locked back={{ href: "/list", label: "Kitchen list" }} title="Add to the list" />;
  const me = meOf(l.members, session);
  const { add, already } = newRows(parseList(text), l.items);
  // Which of them the field has ready now: they'll go straight to From your field (as addToList matches them).
  const ready = new Map(
    add.map((p) => {
      const match = l.field(matchCrop(p.name));
      return [p.name, match?.readyInDays === 0 ? match : null] as const;
    })
  );

  return (
    <div className="pb-10">
      <BackBar href="/list" label="Kitchen list" />
      <div className="rise px-8 pt-3">
        <h1 className="font-mincho text-[32px] font-normal leading-[1.2]">Add to the list</h1>
        <textarea
          ref={area}
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={1}
          placeholder="Leeks, milk, rice…"
          aria-label="Add to the list"
          className="mt-3.5 block min-h-[52px] w-full resize-none overflow-hidden border-0 border-b-[1.5px] border-ink bg-transparent py-3 text-[17px] text-ink outline-none placeholder:text-ink-soft"
        />
      </div>
      {add.length ? (
        <section aria-label="Tidied into rows" className="px-8 pt-6">
          <h2 className="font-mincho text-[22px] font-normal">Tidied into rows</h2>
          <ul className="pt-1">
            {add.map((p, i) => {
              const match = ready.get(p.name);
              return (
                <li key={p.name} className="k-unfold relative flex min-h-[52px] items-center gap-2.5 border-b border-rule py-2 text-[17px]" style={{ "--i": i } as React.CSSProperties}>
                  {match ? <Dot className="top-5" /> : null}
                  <div>
                    <p>
                      {p.name}
                      <Qty qty={p.qty} />
                    </p>
                    {match ? <p className="text-[16px] text-ink-soft">From your field · {match.space?.name ?? "at home"}</p> : null}
                  </div>
                  <Initial member={me} />
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
      <div className="px-8">
        {already.length ? (
          <p className="pt-2.5 text-[16px] text-ink-soft">
            {listWords(already)} {already.length === 1 ? "is" : "are"} already on the list, so {already.length === 1 ? "it's" : "they're"} left out.
          </p>
        ) : null}
        <Button
          variant="accent"
          className="mt-4 w-full"
          disabled={!add.length || busy}
          onClick={async () => {
            setBusy(true);
            try {
              await addToList(db, householdId, add, me?.id ?? null, l.today);
              router.push("/list");
            } finally {
              setBusy(false);
            }
          }}
        >
          Add these to our list
        </Button>
      </div>
    </div>
  );
}

/** K03 In the shop: 64 px rows, one hand; a tick is one brush stroke, and the row sinks into the bag. */
export function Shopping() {
  const { db } = useData();
  const router = useRouter();
  const l = useList();
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const set = () => setOnline(navigator.onLine);
    set();
    window.addEventListener("online", set);
    window.addEventListener("offline", set);
    return () => {
      window.removeEventListener("online", set);
      window.removeEventListener("offline", set);
    };
  }, []);
  if (!l) return <PageLoader back={{ href: "/list", label: "Kitchen list" }} />;
  if (l.locked) return <Locked back={{ href: "/list", label: "Kitchen list" }} title="Shopping" line="In the shop" />;
  // Nothing moves while shopping: every open item, in the order it went on the list.
  const toGet = [...l.view.shop.map((x) => x.item), ...l.view.field.map((x) => x.item)].sort((a, b) => a.created_at - b.created_at);
  const row = "tap relative flex min-h-16 w-full items-center border-b border-rule text-left text-[20px] font-medium";

  return (
    <div className="relative pb-10">
      <BackBar href="/list" label="Kitchen list" />
      <div className="pointer-events-none absolute right-6 top-14 text-ink">
        <ClothBag />
      </div>
      <div className="rise px-8 pt-3">
        <p className="text-[16px] text-ink-soft">In the shop</p>
        <h1 className="pt-1.5 font-mincho text-[32px] font-normal leading-[1.2]">Shopping</h1>
        {!online ? <p className="max-w-[236px] pt-1 text-[16px] text-ink-soft">No signal down here. Ticks stay on this phone and reach the family when you&apos;re back up.</p> : null}
      </div>
      <ul className="px-8 pt-3.5">
        {toGet.map((item) => (
          <li key={item.id}>
            {/* Named by what it shows (WCAG 2.5.3), with what a tap does after it for screen readers. */}
            <button type="button" className={row} onClick={() => void setBought(db, item.id, true)}>
              <span>
                {item.name}
                <Qty qty={item.qty} />
                <span className="sr-only">: put it in the bag.</span>
              </span>
              <Initial member={l.who(item.added_by)} />
            </button>
          </li>
        ))}
      </ul>
      {l.view.bag.length ? (
        <>
          <p className="px-8 pt-[22px] text-[16px] text-ink-soft">In the bag</p>
          <ul className="px-8">
            {l.view.bag.map((item) => (
              <li key={item.id} className="k-sink">
                <button type="button" className={`${row} text-ink-soft`} onClick={() => void setBought(db, item.id, false)}>
                  <span className="relative">
                    {item.name}
                    <span className="sr-only">: in the bag. Tap to take it out.</span>
                    <BrushStrike />
                  </span>
                  <Initial member={l.who(item.added_by)} />
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <div className="px-8 pt-6">
        <Button
          variant="accent"
          className="h-14 w-full"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await doneShopping(db, l.items);
              router.push("/list");
            } finally {
              setBusy(false);
            }
          }}
        >
          Done shopping
        </Button>
      </div>
    </div>
  );
}

/** K08 Who sees the list: the same people as the field, and a privacy note that is true of the code. */
export function WhoSees() {
  const { session } = useData();
  const members = useMembers();
  const sharing = useMeta<Sharing>(SHARING_KEY, undefined);
  if (!members) return <PageLoader back={{ href: "/list", label: "Kitchen list" }} />;
  const me = meOf(members, session);
  const adults = members.filter((m) => m.kind === "adult");
  const children = members.filter((m) => m.kind === "child");
  return (
    <div className="pb-10">
      <BackBar href="/list" label="Kitchen list" />
      <div className="rise px-8 pt-3">
        <h1 className="font-mincho text-[32px] font-normal leading-[1.2]">Who sees the list</h1>
        <p className="pt-1 text-[16px] text-ink-soft">The same people who share the field.</p>
      </div>
      <ul className="rise px-8 pt-3" style={{ "--i": 1 } as React.CSSProperties}>
        {adults.map((m) => (
          <li key={m.id} className="flex min-h-[52px] items-center gap-2.5 border-b border-rule text-[17px]">
            <span>
              {m.name}
              {m.id === me?.id ? <span className="text-[16px] text-ink-soft"> · this phone</span> : null}
            </span>
            <Initial member={m} />
          </li>
        ))}
      </ul>
      {children.length ? (
        <p className="rise px-8 pt-2.5 text-[16px] text-ink-soft" style={{ "--i": 2 } as React.CSSProperties}>
          {listWords(children.map((c) => c.name))} see only the jobs you give them.
        </p>
      ) : null}
      {/* True of the code: list rows reach the server only sealed with the family's key (lib/data/sync.ts, migration 20261218100000). */}
      <div className="rise mx-8 mt-[26px] border-b border-t border-rule border-t-ink py-4" style={{ "--i": 3 } as React.CSSProperties}>
        <p className="font-mincho text-[20px] leading-[1.6]">
          {sharing
            ? "Your list is shared only with your family. It passes through our server sealed with your family's key, so we can't read it. We don't know what you buy, and no shop does either."
            : "Your list stays on your phones and is shared only with your family. We don't know what you buy, and no shop does either."}
        </p>
      </div>
      <p className="rise px-8 pt-[18px] text-[17px]" style={{ "--i": 4 } as React.CSSProperties}>
        No shop links, no prices, no ads.
      </p>
      {/* True of the code: growCard runs on the phone (core/kitchen.ts), from rows already here. */}
      <p className="rise px-8 pt-2 text-[16px] text-ink-soft" style={{ "--i": 4 } as React.CSSProperties}>
        Suggestions of things to grow are worked out on your phones, from the list, your spaces and the season.
      </p>
      {sharing ? (
        <p className="rise px-8 pt-2 text-[16px] text-ink-soft" style={{ "--i": 5 } as React.CSSProperties}>
          A family phone can&apos;t see the list?{" "}
          <Link href="/list/key" className="tap inline-flex min-h-11 items-center underline underline-offset-4">
            Show it the family&apos;s key
          </Link>
          .
        </p>
      ) : null}
      <div className="rise px-8 pt-[22px]" style={{ "--i": 6 } as React.CSSProperties}>
        <ButtonLink href="/family" variant="outline" className="w-full">
          Add someone to the family
        </ButtonLink>
      </div>
    </div>
  );
}
