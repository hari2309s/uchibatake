"use client";

import { PageLoader } from "@/components/ui/page-loader";
import { cropById } from "@uchibatake/content";
import { useRouter } from "next/navigation";
import { BackBar } from "@/components/ui/bars";
import { Button } from "@/components/ui/button";
import { Seal } from "@/components/ui/seal";
import { useMembers, usePlantings, useSettings, useSpace, useTask } from "@/lib/data/hooks";
import { inUnits } from "@uchibatake/core/forecast";
import { freshTask, taskStands } from "@uchibatake/core/night";
import { dayOnlyFor } from "@uchibatake/core/queries";
import { useForecastState } from "@/lib/forecast-context";
import { meOf } from "@/lib/data/me";
import { useData } from "@/lib/data/provider";
import { skipTask, snoozeTask } from "@/lib/data/repo";
import { completeJob, reopenJob } from "@/lib/data/list";
import { addDays } from "@uchibatake/core/dates";
import { useToday } from "@/lib/use-today";
import { listWords } from "@uchibatake/core/words";
import { plantName } from "./parts";

/** M09 Task detail: how, why today, and four calm ways to answer it. */
export function TaskDetail({ id }: { id: string }) {
  const { db, session } = useData();
  const router = useRouter();
  // A night's job in the newest forecast's words (core/night freshTask: "down to −6°", as Home says it).
  const { forecast } = useForecastState();
  const stored = useTask(id);
  const task = stored ? freshTask(stored, forecast) : stored;
  const space = useSpace(task?.space_id ?? "");
  const plantings = usePlantings();
  const members = useMembers();
  const today = useToday();
  const units = useSettings()?.units;
  if (task === null) return <BackBar href="/" label="Today" />;
  if (!task || !today) return <PageLoader back={{ href: "/", label: "Today" }} />;
  const me = meOf(members, session)?.id ?? null;
  const plants = (plantings ?? []).filter((p) => task.planting_ids.includes(p.id)).map((p, i) => (i ? plantName(p).toLowerCase() : plantName(p)));
  const context = [space?.name, plants.length ? listWords(plants).replace(/^./, (c) => c.toLowerCase()) : null].filter(Boolean).join(" · ");
  const assignee = members?.find((m) => m.id === task.assignee_id);
  const doneBy = members?.find((m) => m.id === task.done_by);
  // A watering job on one crop can borrow that crop's own water line as the tip.
  const crop = task.planting_ids.length === 1 ? cropById((plantings ?? []).find((p) => p.id === task.planting_ids[0])?.crop_id ?? "") : undefined;
  // Opened from a link after the newest forecast called the night off: it says so, rather than the old warning.
  const calledOff = !taskStands(task, forecast);
  const why = calledOff ? "The newest forecast has called this off, so it isn't needed tonight." : (task.why ?? task.detail) && inUnits(task.why ?? task.detail ?? "", units, task.temp_c);
  const rows = ([["How", task.how ?? (crop?.care?.water && /water/i.test(task.title) ? crop.care.water : null)], ["Why today", why]] as const).filter(([, v]) => v);
  // A job made for its day alone (the fleece before tonight's frost) can't be put off to tomorrow (core/queries dayOnlyFor).
  const putOff = !dayOnlyFor(task);
  const leave = () => router.push("/");

  return (
    <div className="flex min-h-[calc(100dvh-120px)] flex-col pb-6">
      <BackBar href="/" label="Today" />
      <div className="rise flex flex-col gap-2 px-8 pt-1">
        <h1 className="font-mincho text-[30px] font-normal leading-[1.2] text-balance">{task.title}</h1>
        {context ? <p className="body-copy">{context}</p> : null}
        {assignee ? <p className="text-[16px] text-ink-soft">{assignee.name}&apos;s job</p> : null}
      </div>
      {rows.length ? (
        <div className="rise mt-4 flex flex-col px-8" style={{ "--i": 1 } as React.CSSProperties}>
          {rows.map(([k, v]) => (
            <div key={k} className="grid grid-cols-[64px_1fr] gap-3 border-t border-rule py-3 last:border-b">
              <span className="text-[16px] text-ink-soft">{k}</span>
              <span className="text-[17px] leading-[1.55]">{v}</span>
            </div>
          ))}
        </div>
      ) : null}

      <div className="rise mt-auto flex flex-col gap-1.5 px-8 pt-8" style={{ "--i": 2 } as React.CSSProperties}>
        <div className="flex min-h-[58px] items-center justify-center gap-4 pb-2.5">
          {task.done_at ? (
            <>
              <Seal kind="済" size={44} press label="Done" />
              <span className="text-[16px] text-ink-soft">{doneBy ? `Done by ${doneBy.name}` : "Done"}</span>
            </>
          ) : null}
        </div>
        <Button onClick={() => void (task.done_at ? reopenJob(db, task.id, today) : completeJob(db, task.id, me, today))}>{task.done_at ? "Undo" : "Done"}</Button>
        {task.done_at ? null : (
          <div className={`grid border-t border-rule pt-1 ${putOff ? "grid-cols-3" : "grid-cols-2"}`}>
            <button
              type="button"
              className="tap min-h-12 text-[15px] leading-[1.3] text-ink-soft"
              onClick={async () => {
                // completeJob settles the kitchen list itself; a failed save keeps the page here.
                try {
                  await completeJob(db, task.id, me, today);
                } catch {
                  return;
                }
                leave();
              }}
            >
              Already done
            </button>
            {putOff ? (
              <button
                type="button"
                className="tap min-h-12 text-[15px] text-ink-soft"
                onClick={async () => {
                  await snoozeTask(db, task.id, addDays(today, 1));
                  leave();
                }}
              >
                Tomorrow
              </button>
            ) : null}
            <button
              type="button"
              className="tap min-h-12 text-[15px] text-ink-soft"
              onClick={async () => {
                await skipTask(db, task.id);
                leave();
              }}
            >
              Skip this one
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
