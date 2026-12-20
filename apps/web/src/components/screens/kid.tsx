"use client";

import { PageLoader } from "@/components/ui/page-loader";
import Link from "next/link";
import { Avatar } from "@/components/ui/avatar";
import { Seal } from "@/components/ui/seal";
import { useMembers, useSettings, useTasksById } from "@/lib/data/hooks";
import { useStandingTasks } from "@/lib/forecast-context";
import { cropById } from "@uchibatake/content";
import { inUnits } from "@uchibatake/core/forecast";
import { useData } from "@/lib/data/provider";
import { completeJob, reopenJob } from "@/lib/data/list";
import { Colander, CountDots, CountStems } from "@/components/kitchen/drawings";
import { useToday } from "@/lib/use-today";
import { capitalise, numberWord } from "@uchibatake/core/words";
import { pickJob, pickJobIdOf, tooYoungToRead } from "@uchibatake/core/kitchen";

/** M14 Kid job view: big words, their own mark, and a box they press to stamp 済 themselves. */
export function KidJobs({ memberId }: { memberId: string }) {
  const { db } = useData();
  const today = useToday();
  const members = useMembers();
  // As Home has them: a job tonight's newer forecast calls off isn't asked of a child either.
  const tasks = useStandingTasks(today ?? "");
  const units = useSettings()?.units;
  const me = members?.find((m) => m.id === memberId);
  // K10: each carrying job's picking job, read by id (it may have been picked on another day).
  const picks = useTasksById((tasks ?? []).flatMap((t) => (t.assignee_id === memberId ? (pickJobIdOf(t.id) ?? []) : [])));
  if (!today || !members || !tasks || !picks) return <PageLoader />;
  if (!me)
    return (
      <div className="flex min-h-dvh flex-col items-start gap-4 px-8 pt-16">
        <p className="text-[19px] text-ink-body">We can&apos;t find that page of jobs.</p>
        <Link href="/family" className="tap flex min-h-14 items-center text-[19px] underline underline-offset-[5px]">
          Back to the family
        </Link>
      </div>
    );
  // "Mira's job: a snail check" → "Snail check" (a plain prefix, never a pattern built from a name).
  const jobName = (title: string) => {
    const prefix = `${me.name}'s job: `;
    const rest = title.toLowerCase().startsWith(prefix.toLowerCase()) ? title.slice(prefix.length) : title;
    return capitalise(rest.replace(/^an?\s+/i, ""));
  };
  const jobs = tasks.filter((t) => t.assignee_id === me.id);
  const pictureOnly = tooYoungToRead(me);
  const left = jobs.filter((t) => !t.done_at).length;

  return (
    <div className="flex min-h-dvh flex-col">
      <div className="flex flex-col gap-[22px] px-8 pt-10">
        <div className="rise flex items-center gap-4">
          <span className="scale-[1.55]">
            <Avatar mark={me.mark} size={46} selected />
          </span>
          <div className="flex flex-col gap-0.5 pl-3">
            <h1 className="font-mincho text-[40px] font-normal leading-none">Hi, {me.name}</h1>
            <span className="text-[19px] text-ink-soft">{jobs.length === 0 ? "No jobs today" : left === 0 ? "All done today" : `${capitalise(numberWord(left))} ${left === 1 ? "job" : "jobs"} today`}</span>
          </div>
        </div>
        <ul className="flex flex-col border-b border-rule">
          {jobs.map((t, i) => {
            // A picking job from the kitchen list (K10): the number drawn to count. Stems for herbs, rings for the rest.
            const job = pickJob(t);
            const crop = job ? cropById(job.cropId) : undefined;
            const scale = pictureOnly ? 1.6 : 1;
            const drawing = job?.count ? crop?.kind === "herb" ? <CountStems n={job.count} scale={scale} className="my-1 text-ink" /> : <CountDots n={job.count} scale={scale} className="my-1 text-ink" /> : null;
            // Stamped, and it was for someone (K10): the instructions give way to "Done. Ida has the chives."
            // The carrying job's stamp, once the picking is stamped too, means it's with them; its crop is the
            // picking job's. (A picking job made before carrying was its own asked them to bring it: the same line.)
            const pickId = pickJobIdOf(t.id);
            const picked = pickId ? picks.get(pickId) : undefined;
            const carried = picked ? pickJob(picked) : null;
            const handedCrop = pickId ? (carried ? cropById(carried.cropId) : undefined) : crop;
            const forWhom = t.done_at && t.for_id && (pickId ? picked?.done_at : crop) ? members.find((m) => m.id === t.for_id) : undefined;
            // The carrying, drawn for a child too young to read: the colander, and the mark of whoever it's for.
            const carryTo = pickId && pictureOnly ? members.find((m) => m.id === t.for_id) : undefined;
            const carryDrawing = carryTo ? (
              <span className="my-1 flex flex-wrap items-center gap-3 text-ink" aria-hidden>
                <Colander width={88} />
                <span className="text-[28px] text-ink-soft">→</span>
                <Avatar mark={carryTo.mark} size={48} />
              </span>
            ) : null;
            const handed = forWhom ? (handedCrop ? `Done. ${forWhom.name} has the ${handedCrop.name.toLowerCase()}.` : `Done. ${forWhom.name} has them.`) : null;
            // A stamped carrying without its picking (taken off the list another way) keeps no instructions.
            const detail = handed ?? (pickId && t.done_at ? null : t.detail ? inUnits(t.detail, units, t.temp_c) : null);
            return (
              <li key={t.id} className="rise flex items-center gap-5 border-t border-rule py-[22px]" style={{ "--i": i + 1 } as React.CSSProperties}>
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  {pictureOnly && (drawing ?? carryDrawing) ? (
                    // Too young to read: the drawing is theirs, large; the words are for the grown-up beside them.
                    <>
                      {drawing ?? carryDrawing}
                      <span className="text-[16px] leading-normal text-ink-soft">
                        To read together: {jobName(t.title)}.{detail ? ` ${detail}` : ""}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="font-mincho text-[30px] leading-[1.2]">{jobName(t.title)}</span>
                      {drawing}
                      {detail ? <span className="text-[19px] leading-[1.45] text-ink-soft">{detail}</span> : null}
                    </>
                  )}
                </div>
              <label className="tap flex h-24 w-24 flex-none cursor-pointer items-center justify-center rounded-[6px] border-[2.5px] border-dashed border-ink has-[:checked]:border-transparent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-4 has-[:focus-visible]:outline-ink">
                <input type="checkbox" className="sr-only" aria-label={`${t.title}: done`} checked={!!t.done_at} onChange={() => void (t.done_at ? reopenJob(db, t.id, today) : completeJob(db, t.id, me.id, today)).catch(() => undefined)} />
                {t.done_at ? <Seal kind="済" size={88} press /> : null}
              </label>
            </li>
            );
          })}
        </ul>
        {jobs.length ? <p className="rise text-[19px] leading-normal text-ink-body">Press the box when you&apos;re done. You get to stamp it yourself.</p> : null}
      </div>
      <div className="mt-auto flex items-center justify-between px-8 pb-10 pt-10">
        <Link href="/family" className="tap flex min-h-14 items-center text-[19px] underline underline-offset-[5px]">
          Not {me.name}?
        </Link>
        <Link href="/" className="tap flex min-h-14 items-center text-[19px] text-ink-soft">
          Grown-ups ›
        </Link>
      </div>
    </div>
  );
}
