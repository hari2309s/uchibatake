"use client";

import { savePhotos } from "@/lib/photos";
import { PhotoPicker, type PickedPhoto } from "@/components/ui/photo-picker";
import { useEffect, useState } from "react";
import { readyStampSound, STAMP_LANDS_MS, stampLanded } from "@/lib/stamp";
import { AvatarPicker } from "@/components/ui/avatar";
import { ActionDock, Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/choice";
import { Field } from "@/components/ui/field";
import { Seal } from "@/components/ui/seal";
import { Sheet } from "@/components/ui/sheet";
import { Stepper } from "@/components/ui/stepper";
import { useMembers, useSettings } from "@/lib/data/hooks";
import { useData } from "@/lib/data/provider";
import { logHarvest, update } from "@/lib/data/repo";
import type { Planting } from "@uchibatake/core/types";
import { useToday } from "@/lib/use-today";
import { listWords } from "@uchibatake/core/words";
import { cropById } from "@uchibatake/content";
import { plantName } from "./parts";

/**
 * What a weight of leaves or herbs looks like in the kitchen, under the grams (06a: kale, "about 400 g, a big
 * colander"). Worded as an amount ("fills a big colander"), so it isn't read as the name of something. Only
 * for crops picked by the bowlful: a few hundred grams of tomatoes or courgettes doesn't fill a colander.
 */
function measureFor(grams: number): string {
  if (grams < 60) return "a small handful";
  if (grams < 150) return "about a bowlful";
  if (grams < 300) return "a full bowl";
  if (grams < 700) return "fills a big colander";
  return "fills a basket";
}

/** 06a Log a harvest, then 06b: the 収 stamp comes down (heavy, with its thunk: lib/stamp.ts). */
export function HarvestSheet({ planting, spaceName, open, onClose, onLogged }: { planting: Planting; spaceName: string; open: boolean; onClose: () => void; onLogged?: () => unknown }) {
  const { db, householdId } = useData();
  const today = useToday();
  const members = useMembers();
  // Fruit, and crops picked one by one (tomatoes, courgettes): counted first, and their weight has no
  // kitchen picture (measureFor is for leaves and herbs by the bowlful).
  const crop = planting.crop_id ? cropById(planting.crop_id) : undefined;
  const oneByOne = !!crop && (crop.countedOneByOne || crop.kind === "fruit");
  const [unit, setUnit] = useState<"count" | "g">(oneByOne ? "count" : "g");
  const [grams, setGrams] = useState(200);
  const [count, setCount] = useState(3);
  const [pickers, setPickers] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [stamped, setStamped] = useState<string | null>(null);
  const [stampKey, setStampKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [photoNote, setPhotoNote] = useState<string | null>(null);
  const name = plantName(planting);
  const stampSound = useSettings()?.stampSound ?? true;
  // Each time the stamp comes down (logged, or replayed): the thunk and the buzz as it meets the paper.
  useEffect(() => {
    if (!stamped) return;
    const t = setTimeout(() => stampLanded(stampSound), STAMP_LANDS_MS);
    return () => clearTimeout(t);
    // Once per stamp: not again if the setting changes while it shows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stamped, stampKey]);
  const close = () => {
    setStamped(null);
    setPhotos([]);
    setPhotoNote(null);
    onClose();
  };

  return (
    <Sheet open={open} onClose={close} title={stamped ? "Harvest logged" : "Log a harvest"}>
      {stamped ? (
        <div className="flex flex-col items-center px-8 pb-[34px] text-center">
          <div className="mt-8">
            <Seal key={stampKey} kind="収" size={88} press heavy label="Harvest logged" />
          </div>
          <p className="mt-7 px-2 text-[17px] leading-[1.55] text-ink-body">{stamped}</p>
          {photoNote ? (
            <p role="status" className="mt-2 text-[16px] text-ink-soft">
              {photoNote}
            </p>
          ) : null}
          <button
            type="button"
            className="mt-2.5 min-h-11 text-[16px] text-ink-soft underline underline-offset-4"
            onClick={() => {
              readyStampSound();
              setStampKey((k) => k + 1);
            }}
          >
            Replay the stamp
          </button>
          <div className="mt-6 w-full">
            <Button onClick={close}>Done</Button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!today || saving) return;
            // In the tap itself: the stamp's thunk may play when it lands, after the save.
            readyStampSound();
            setSaving(true);
            try {
            const amount = unit === "g" ? grams : count;
            const h = await logHarvest(db, {
              planting_id: planting.id,
              crop_id: planting.crop_id,
              amount,
              unit,
              measure: unit === "g" && !oneByOne ? measureFor(grams) : null,
              picked_by: pickers,
              picked_on: today,
              note: note.trim() || null,
              photo_ids: [],
            });
            if (photos.length) {
              try {
                const ids = await savePhotos(db, householdId, photos.map((p) => p.photo!), { table: "harvests", id: h.id });
                await update(db.harvests, h.id, { photo_ids: ids });
              } catch {
                // The harvest is logged; only the photos didn't fit (a full phone, usually).
                setPhotoNote("The harvest is logged, but the photos couldn't be kept. The phone may be full.");
              }
            }
            setPhotos([]);
            const who = members?.filter((m) => pickers.includes(m.id)).map((m) => m.name) ?? [];
            const howMuch = unit === "g" ? `about ${grams} g` : `${count}`;
            setStamped(`${name}, ${howMuch}${who.length ? `, picked by ${listWords(who)}` : ""}.`);
            setNote("");
            // The harvest is logged whatever follows (a list item ticked by it, say): never logged twice.
            void Promise.resolve()
              .then(onLogged)
              .catch(() => undefined);
            } finally {
              setSaving(false);
            }
          }}
        >
          <div className="mx-8 mt-4 flex min-h-14 items-center justify-between border-y border-rule">
            <span className="text-[17px] font-medium">
              {name} · {spaceName}
            </span>
          </div>
          <div className="mx-8 mt-[18px] flex items-center justify-between">
            <span className="text-[17px]">How much?</span>
            <Segmented label="Measure by" value={unit} onChange={setUnit} options={[{ value: "count", label: "Count" }, { value: "g", label: "Weight" }]} />
          </div>
          <div className="mx-8 mt-3.5">
            {unit === "g" ? (
              <Stepper label="How much, in grams" value={grams} display={`about ${grams} g`} measure={oneByOne ? undefined : measureFor(grams)} step={50} min={50} max={5000} onChange={setGrams} />
            ) : (
              <Stepper label="How many" value={count} display={String(count)} step={1} min={1} max={500} onChange={setCount} />
            )}
          </div>
          <div className="mx-6 mt-5">{members ? <AvatarPicker legend="Who picked it?" members={members.map((m) => ({ id: m.id, name: m.name, mark: m.mark }))} value={pickers} onChange={setPickers} /> : null}</div>
          <div className="mx-8 mt-[18px]">
            <Field label="A note" hideLabel placeholder="For Saturday's stamppot" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <div className="mx-8 mt-[18px]">
            <PhotoPicker value={photos} onChange={setPhotos} max={3} />
          </div>
          <ActionDock>
            <Button type="submit" disabled={saving}>
              Save harvest
            </Button>
          </ActionDock>
        </form>
      )}
    </Sheet>
  );
}
