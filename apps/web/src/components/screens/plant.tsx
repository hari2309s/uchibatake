"use client";

import type { SealKind } from "@/components/ui/seal";
import type { JournalEntry } from "@uchibatake/core/types";
import { PhotoFrame } from "@/components/ui/photo";
import { usePhotos } from "@/components/ui/photo-picker";
import { useRouter } from "next/navigation";
import { EditPlantSheet } from "./edit-plant";
import { PageLoader } from "@/components/ui/page-loader";
import { placeOf } from "@/lib/place-climate";
import { cropById } from "@uchibatake/content";
import Link from "next/link";
import { useState, ViewTransition } from "react";
import { BackBar } from "@/components/ui/bars";
import { Button } from "@/components/ui/button";
import { Enso } from "@/components/ui/enso";
import { Hitokoto } from "@/components/ui/notes";
import { Seal } from "@/components/ui/seal";
import { useHarvests, useHousehold, useJournal, usePlanting, useSpace } from "@/lib/data/hooks";
import { formatDay } from "@uchibatake/core/dates";
import { growthStatus } from "@uchibatake/core/growth";
import { plantStory } from "@uchibatake/core/story";
import { isIndoors } from "@uchibatake/core/space-words";
import { useToday } from "@/lib/use-today";
import { LotsOfThese } from "@/components/kitchen/list";
import { HarvestSheet } from "./harvest-sheet";
import { plantName, Section, shortDate } from "./parts";

const START_WORDS = { seed: "Sown", plant: "Planted", scraps: "Started from scraps", existing: "Already growing when we began" } as const;

/** 05 Plant detail: where it is in its season, its rhythm, its story. */
export function PlantDetail({ id, editing: fromRoute = false }: { id: string; editing?: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(fromRoute);
  const p = usePlanting(id);
  const household = useHousehold();
  const space = useSpace(p?.space_id ?? "");
  const harvests = useHarvests(id);
  const journal = useJournal(id);
  const today = useToday();
  const [harvesting, setHarvesting] = useState(false);
  if (p === null) return <BackBar href="/spaces" label="Spaces" />;
  if (!p || !today) return <PageLoader back={{ href: "/spaces", label: "Spaces" }} />;

  const crop = p.crop_id ? cropById(p.crop_id) : undefined;
  const g = growthStatus(p, today, { indoors: isIndoors(space), place: placeOf(household) });
  const name = plantName(p);
  const since = formatDay(p.started_on, { month: "long" });
  const centre =
    g.closed ? ["Done", "for the season"] : g.readyInDays === 0 ? ["Ready", "to pick"] : g.readyInDays === null ? ["Growing", ""] : g.readyInDays < 14 ? [String(g.readyInDays), "days to go"] : [String(Math.round(g.readyInDays / 7)), "weeks to go"];

  type Moment = { on: string; seal?: SealKind; text: string };
  const pages = journal ?? [];
  const pageLine = (j: JournalEntry): Moment => ({ on: j.written_on, seal: j.seal ?? undefined, text: j.title ? `${j.title}.` : j.text });
  // Newest first, in short lines; within a day, its pages, then its pickings, then the start.
  const RANK = { page: 0, harvest: 1, start: 2 } as const;
  const story = plantStory(p, pages, harvests ?? [])
    .flatMap((m): (Moment & { rank: number })[] =>
      m.kind === "start"
        ? [...(m.page ? [{ ...pageLine(m.page), rank: RANK.page }] : []), { on: m.on, text: `${START_WORDS[p.start_method]}${p.quantity_note ? `: ${p.quantity_note}` : ""}.`, rank: RANK.start }]
        : m.kind === "page"
          ? [{ ...pageLine(m.page), rank: RANK.page }]
          : [{ on: m.on, seal: "収", text: m.harvest.note ?? (m.harvest.unit === "g" ? `About ${m.harvest.amount} g picked.` : `${m.harvest.amount} picked.`), rank: RANK.harvest }]
    )
    .sort((a, b) => b.on.localeCompare(a.on) || a.rank - b.rank)
    .slice(0, 8);

  // Its photos: from its journal pages and its harvests, newest first.
  const photoIds = [
    ...pages.map((j) => ({ on: j.written_on, ids: j.photo_ids })),
    ...(harvests ?? []).map((h) => ({ on: h.picked_on, ids: h.photo_ids })),
  ]
    .sort((a, b) => b.on.localeCompare(a.on))
    .flatMap((x) => x.ids)
    .slice(0, 30); // the newest six that are on this phone are shown (pages from another phone carry ids without photos)
  const rhythm = ([["Water", crop?.care?.water], ["Feed", crop?.care?.feed], ["Pick", crop?.care?.pick]] as const).filter(([, v]) => v);

  return (
    <div className="pb-10">
      <BackBar
        href={space ? `/spaces/${space.id}` : "/spaces"}
        label={space?.name ?? "Spaces"}
        right={
          <button type="button" onClick={() => setEditing(true)} className="tap flex min-h-11 items-center px-2 text-[17px]">
            Edit
          </button>
        }
      />
      <div className="relative flex justify-center pt-3">
        <ViewTransition name={`enso-${p.id}`} share="enso-morph" default="none">
          <div className="relative h-[210px] w-[210px]">
            <Enso value={g.progress} closed={g.closed} size={210} weight={2.7} />
            {/* Sized to sit well inside the ring: short words large, longer ones smaller. */}
            <div className="fade-in absolute inset-[38px] flex flex-col items-center justify-center gap-1 text-center" style={{ animationDelay: "450ms" }}>
              <span className="font-mincho leading-none" style={{ fontSize: centre[0].length <= 3 ? 40 : centre[0].length <= 5 ? 30 : 24 }}>
                {centre[0]}
              </span>
              {centre[1] ? <span className="text-[15px] leading-tight text-ink-soft">{centre[1]}</span> : null}
            </div>
          </div>
        </ViewTransition>
      </div>
      <div className="rise flex flex-col gap-1.5 px-8 pt-6">
        <h1 className="font-mincho text-[38px] font-normal leading-[1.1]">{name}</h1>
        <p className="text-[16px] text-ink-soft">{space ? `In the ${space.name.toLowerCase()} since ${since}` : `Since ${since}`}</p>
        <p className="mt-1.5 text-[17px] leading-[1.55]">{g.label}.</p>
      </div>

      {crop?.care?.pick ? (
        <div className="rise mx-8 mt-6 border border-rule bg-card p-5" style={{ "--i": 1 } as React.CSSProperties}>
          <Hitokoto title="When to pick">{crop.care.pick}</Hitokoto>
        </div>
      ) : null}

      {rhythm.length ? (
        <Section title="Its rhythm" i={2} className="pt-9">
          <div className="flex flex-col pt-2">
            {rhythm.map(([k, v]) => (
              <div key={k} className="grid grid-cols-[80px_1fr] gap-3 border-t border-rule py-3.5 last:border-b">
                <span className="text-[16px] text-ink-soft">{k}</span>
                <span className="text-[17px] leading-normal">{v}</span>
              </div>
            ))}
          </div>
        </Section>
      ) : null}

      {photoIds.length ? <PlantPhotos ids={photoIds} name={name} /> : null}
      <Section title="Its story so far" aside="See it all" href={`/plants/${p.id}/timeline`} i={4} className="pt-9">
        <ol className="flex flex-col gap-[18px] pt-3.5">
          {story.map((m, i) => (
            <li key={i} className="grid grid-cols-[64px_1fr] gap-3">
              <span className="font-mincho text-[16px] text-ink-soft">{shortDate(m.on)}</span>
              <span className="flex items-start gap-2.5 text-[16px] leading-normal">
                {m.seal ? <Seal kind={m.seal} size={24} /> : null}
                <span>{m.text}</span>
              </span>
            </li>
          ))}
        </ol>
      </Section>

      {p.status === "growing" ? (
        <div className="rise px-8 pt-7" style={{ "--i": 4 } as React.CSSProperties}>
          <Button className="h-[54px]" onClick={() => setHarvesting(true)}>
            Log a harvest
          </Button>
        </div>
      ) : null}
      {p.status === "growing" ? (
        <div className="rise flex flex-wrap justify-center gap-x-6 px-8 pt-6" style={{ "--i": 5 } as React.CSSProperties}>
          {crop ? <LotsOfThese cropId={crop.id} name={crop.name} className="tap flex min-h-11 items-center text-[16px] text-ink-soft underline underline-offset-4" /> : null}
          <Link href={`/plants/${p.id}/check`} className="tap flex min-h-11 items-center text-[16px] text-ink-soft underline underline-offset-4">
            Something looks wrong?
          </Link>
          <Link href={`/plants/${p.id}/end`} className="tap flex min-h-11 items-center text-[16px] text-ink-soft underline underline-offset-4">
            The season&apos;s over
          </Link>
          <Link href={`/plants/${p.id}/lost`} className="tap flex min-h-11 items-center text-[16px] text-ink-soft underline underline-offset-4">
            It didn&apos;t make it
          </Link>
        </div>
      ) : null}
      <HarvestSheet planting={p} spaceName={space?.name ?? ""} open={harvesting} onClose={() => setHarvesting(false)} />
      <EditPlantSheet
        planting={p}
        atOwnAddress={fromRoute}
        open={editing}
        onClose={() => {
          setEditing(false);
          if (fromRoute) router.replace(`/plants/${p.id}`);
        }}
      />
    </div>
  );
}

/** The plant's photos (Fix Pass photo direction): the newest large, the rest in a matted pair grid. */
function PlantPhotos({ ids, name }: { ids: string[]; name: string }) {
  const photos = usePhotos(ids).slice(0, 6);
  if (!photos.length) return null;
  const [first, ...rest] = photos;
  return (
    <Section title="Photos" i={3} className="pt-9">
      <div className="flex flex-col gap-3 pt-3">
        <PhotoFrame src={first.url} alt={`${name}, the latest photo`} height={230} />
        {rest.length ? (
          <div className="grid grid-cols-2 gap-3">
            {rest.map((p) => (
              <PhotoFrame key={p.id} src={p.url} alt={name} height={130} />
            ))}
          </div>
        ) : null}
      </div>
    </Section>
  );
}
