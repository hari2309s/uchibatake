"use client";

import { PageLoader } from "@/components/ui/page-loader";
import { useLiveQuery } from "dexie-react-hooks";
import { useRouter } from "next/navigation";
import { FullNotice } from "@/components/ui/notice";
import { useMembers, useSettings, useNotice } from "@/lib/data/hooks";
import { deg, toUnits } from "@uchibatake/core/forecast";
import { finishedReadings, warmerBy } from "@uchibatake/core/microclimate";
import { protectionById } from "@uchibatake/content";
import { meOf } from "@/lib/data/me";
import { useData } from "@/lib/data/provider";
import { create, live, toggleNoticeItem, update } from "@/lib/data/repo";
import { useToday } from "@/lib/use-today";
import { capitalise, numberWord } from "@uchibatake/core/words";
import { Redirect } from "@/components/app/redirect";
import { useForecastState, useFreshNotice } from "@/lib/forecast-context";
import { calledOffWords, noticeTitle } from "@uchibatake/core/weather";
import { formatDay } from "@uchibatake/core/dates";

/** 13b: the full-screen notice. Each tick stamps 済. */
export function NoticeView({ id }: { id: string }) {
  const { db, householdId, session } = useData();
  const router = useRouter();
  const today = useToday();
  const members = useMembers();
  const settings = useSettings();
  // As the newest forecast has it: a frost that deepened since it was made says so (useFreshNotice), and
  // one it has called off says that (calledOffWords), rather than "Frost tonight" over a mild night.
  const notice = useFreshNotice(useNotice(id));
  const { forecast, ready } = useForecastState();
  const me = meOf(members, session)?.id ?? null;
  // MC08a: the family's own readings refine the forecast ("Your cold frame keeps about 4° of that off").
  const shelterLine = useLiveQuery(async () => {
    const spaces = (await live(db.spaces)).filter((s) => s.shelter?.protections.length);
    const readings = finishedReadings(await live(db.readings), Date.now());
    for (const s of spaces) {
      const rs = readings.filter((r) => r.space_id === s.id).sort((a, b) => b.on.localeCompare(a.on));
      const warm = warmerBy(rs);
      if (warm === null || warm <= 0) continue;
      const what = protectionById(s.shelter!.protections[0])?.name.toLowerCase() ?? "shelter";
      const by = rs.find((r) => r.by)?.by;
      return { what, warm, by };
    }
    return null;
  }, [db]);
  // Opened from a link with no app history behind it: go Home rather than out of the app.
  const leave = () => (window.history.length > 1 ? router.back() : router.replace("/"));
  if (notice === null) return <Redirect to="/" />;
  // A rule-made notice waits for the kept forecast, which may have called it off.
  if (!notice || (!ready && notice.id.startsWith("weather:"))) return <PageLoader />;
  const title = noticeTitle(notice.kind);
  const off = calledOffWords(notice, forecast, settings?.units);
  const who = shelterLine?.by ? members?.find((m) => m.id === shelterLine.by)?.name : undefined;
  const refine = notice.kind === "frost" && shelterLine ? ` From the forecast. Your ${shelterLine.what} keeps about ${Math.abs(toUnits(shelterLine.warm, settings?.units) - toUnits(0, settings?.units))}° of that off, from ${who ? `${who}'s` : "your"} readings.` : "";
  const body = notice.kind === "frost" && notice.low !== null ? `Down to ${deg(notice.low, settings?.units)} in the night.${refine}` : "";
  if (off)
    return (
      <FullNotice
        kind={notice.kind}
        title={off.title}
        body={off.body}
        items={notice.checklist.map((c) => ({ id: c.id, text: c.text, done: !!c.done_at }))}
        onToggle={(item) => void toggleNoticeItem(db, notice.id, item, me)}
        onClose={leave}
        primary={{ label: "Back to the field", onClick: leave }}
      />
    );
  // An earlier day's notice (opened from an old note): its night has passed, so it says which night it was,
  // and offers no reminder for today.
  const past = !!today && notice.for_date < today;
  return (
    <FullNotice
      kind={notice.kind}
      dateLine={past ? formatDay(notice.for_date, { weekday: "long", day: "numeric", month: "long" }) : undefined}
      title={title}
      body={body}
      listHeading={`${capitalise(numberWord(notice.checklist.length))} ${notice.checklist.length === 1 ? "thing" : "things"} before dark`}
      items={notice.checklist.map((c) => ({ id: c.id, text: c.text, done: !!c.done_at }))}
      onToggle={(item) => void toggleNoticeItem(db, notice.id, item, me)}
      onClose={leave}
      primary={{
        label: "All done",
        onClick: async () => {
          await update(db.notices, notice.id, { checklist: notice.checklist.map((c) => (c.done_at ? c : { ...c, done_at: Date.now(), done_by: me })) });
          leave();
        },
      }}
      secondary={
        past
          ? undefined
          : {
              label: notice.remind_at ? `Remind me at ${notice.remind_at}` : "Remind me later",
              onClick: async () => {
                // Linked to the notice, so it follows it: quiet once the frost is called off or everything's done,
                // and its words count what's left then (core/weather noticeReminder).
                const left = notice.checklist.filter((c) => !c.done_at).length;
                if (today) await create(db.reminders, { title: `${title}: ${left} ${left === 1 ? "thing" : "things"} before dark`, on: today, time: notice.remind_at, repeat: "none", task_id: null, planting_id: null, done_at: null, notice_id: notice.id }, householdId);
                leave();
              },
            }
      }
    />
  );
}
