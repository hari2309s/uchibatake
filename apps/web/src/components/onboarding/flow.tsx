"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Progress } from "@/components/ui/bars";
import { Button } from "@/components/ui/button";
import { ChoiceList, Chips, tabId, Tabs } from "@/components/ui/choice";
import { Enso } from "@/components/ui/enso";
import { Field } from "@/components/ui/field";
import { Hitokoto } from "@/components/ui/notes";
import { Column } from "@/components/ui/shell";
import { Stepper } from "@/components/ui/stepper";
import { useData } from "@/lib/data/provider";
import { useHousehold } from "@/lib/data/hooks";
import { Redirect } from "@/components/app/redirect";
import type { Space, SpaceType } from "@uchibatake/core/types";
import { SPACE_NAMES } from "@/lib/onboarding";
import { useToday } from "@/lib/use-today";
import { EMPTY_DRAFT, loadDraft, saveDraft, STEPS, type Draft, type Step } from "./draft";
import { BringField } from "./bring-field";
import { FirstSeasonView } from "./first-season";
import { LocationStep } from "./location-step";

export const NUMERALS = ["一", "二", "三"];

export function Frame({ step, onSkip, children, action }: { step: Step; onSkip?: () => void; children: React.ReactNode; action: React.ReactNode }) {
  return (
    <Column>
      <div className="flex h-12 items-center justify-between pl-8 pr-5">
        <Progress total={STEPS.length} current={STEPS.indexOf(step) + 1} />
        {onSkip ? (
          <button type="button" onClick={onSkip} className="flex h-11 min-w-11 items-center justify-center text-[16px] text-ink-soft">
            Skip
          </button>
        ) : null}
      </div>
      <div className="flex flex-col">{children}</div>
      <div className="rise mt-auto px-8 pb-[34px] pt-8" style={{ "--i": 6 } as React.CSSProperties}>
        {action}
      </div>
    </Column>
  );
}

export function Heading({ title, lede }: { title: string; lede?: string }) {
  return (
    <div className="rise flex flex-col gap-2.5 px-8 pt-6" style={{ "--i": -1 } as React.CSSProperties}>
      <h1 className="font-mincho text-[32px] font-normal leading-[1.2] text-pretty">{title}</h1>
      {lede ? <p className="text-[17px] leading-normal text-ink-soft">{lede}</p> : null}
    </div>
  );
}

const SUN_DISC: Record<NonNullable<Space["sun"]>, React.ReactNode> = {
  // The frame fills this with vermilion; CLAUDE.md keeps vermilion for seals and one primary action, so sumi.
  full: <span className="block h-14 w-14 rounded-full bg-ink" />,
  part: <span className="block h-14 w-14 rounded-full border-2 border-ink" style={{ background: "linear-gradient(90deg, var(--ink) 50%, transparent 50%)" }} />,
  shade: <span className="block h-14 w-14 rounded-full border-2 border-ink" />,
};

/** Onboarding 1–6 (A 02, A 03, 01 Location, A 05, A 06, A 07). */
export function Onboarding({ step }: { step: Step }) {
  const router = useRouter();
  const { db, session } = useData();
  const today = useToday();
  const [draft, setDraft] = useState<Draft | null>(null);

  // Whether the family has changed anything here: the draft as loaded needn't be saved back.
  const edited = useRef(false);

  useEffect(() => {
    // The saved draft, unless the family has already started changing this one.
    loadDraft(db).then((saved) => setDraft((d) => (edited.current && d ? d : saved)));
  }, [db]);

  // Kept as it changes (a state updater only works out the next draft: React may run it twice).
  useEffect(() => {
    if (draft && edited.current) void saveDraft(db, draft);
  }, [db, draft]);

  // Already set up (a returning guest, or someone signing in again): onboarding would overwrite it. Go Home.
  const household = useHousehold();
  if (household?.onboarded_at) return <Redirect to="/" />;

  const change = (patch: Partial<Draft>) => {
    edited.current = true;
    setDraft((d) => ({ ...(d ?? EMPTY_DRAFT), ...patch }));
  };
  const go = (s: Step) => router.push(`/start/${s}`);
  const next = () => {
    const i = STEPS.indexOf(step);
    let n = STEPS[i + 1];
    // No spaces chosen: there's no sun to ask about.
    if (n === "sun" && !draft?.where.length) n = "location";
    go(n ?? "plan");
  };

  if (!draft) return null;

  if (step === "where")
    return (
      <Frame step={step} onSkip={next} action={<Button onClick={next}>Continue</Button>}>
        <Heading title="Where will you grow?" lede="Choose any. You can add more later." />
        <div className="px-8 pt-5">
          <ChoiceList<SpaceType>
            legend="Where will you grow?"
            hideLegend
            value={draft.where}
            onChange={(v) => change({ where: v })}
            options={[
              { value: "balcony", label: "Balcony", hint: "Pots and planters outside" },
              { value: "windowsill", label: "Indoors, on a windowsill", hint: "Herbs and small greens" },
              { value: "rack", label: "Vertical rack", hint: "Shelves, towers, water-grown" },
              { value: "backyard", label: "Backyard", hint: "Beds in the ground" },
              { value: "greenhouse", label: "Greenhouse", hint: "Covered and sheltered" },
            ]}
          />
        </div>
        <BringField />
      </Frame>
    );

  if (step === "sun") return <SunStep draft={draft} change={change} next={next} />;
  if (step === "location") return <LocationStep draft={draft} change={change} next={next} />;

  if (step === "family") {
    const askName = !(session.kind === "account" && session.name);
    return (
      <Frame step={step} onSkip={next} action={<Button onClick={next}>Continue</Button>}>
        <Heading title="Who are you growing for?" />
        <div className="mx-8 mt-5 flex items-center justify-between border-b border-rule pb-[18px]">
          <span className="text-[17px]">People at home</span>
          <Stepper label="People at home" size="small" value={draft.people} min={1} max={20} onChange={(people) => change({ people })} />
        </div>
        <div className="flex flex-col gap-[22px] px-8 pt-5">
          <Chips
            legend="What does your family love to eat?"
            value={draft.likes}
            onChange={(likes) => change({ likes })}
            options={[
              { value: "tomatoes", label: "Tomatoes" },
              { value: "herbs", label: "Herbs" },
              { value: "greens", label: "Leafy greens" },
              { value: "strawberries", label: "Strawberries" },
              { value: "beans", label: "Beans" },
              { value: "miso", label: "Miso soup things" },
              { value: "roots", label: "Root vegetables" },
            ]}
          />
          <Chips
            legend="Anything to keep in mind?"
            value={draft.diet}
            onChange={(diet) => change({ diet: diet.includes("none") && !draft.diet.includes("none") ? ["none"] : diet.filter((x) => x !== "none") })}
            options={[
              { value: "vegetarian", label: "Vegetarian" },
              { value: "vegan", label: "Vegan" },
              { value: "gluten-free", label: "Gluten-free" },
              { value: "none", label: "Nothing special" },
            ]}
          />
          {askName ? <Field label="What should we call you?" autoComplete="given-name" value={draft.name} onChange={(e) => change({ name: e.target.value })} /> : null}
        </div>
      </Frame>
    );
  }

  if (step === "experience")
    return (
      <Frame step={step} onSkip={next} action={<Button onClick={next}>Continue</Button>}>
        <Heading title="Have you grown things before?" lede="There's no wrong answer. We'll go at your pace." />
        <div className="px-8 pt-4">
          <ChoiceList
            legend="Have you grown things before?"
            hideLegend
            variant="card"
            value={draft.experience ? [draft.experience] : []}
            onChange={([v]) => change({ experience: v as Draft["experience"] })}
            options={[
              { value: "never", label: "Never grown anything", hint: "Perfect. We'll start with forgiving plants.", leading: <Enso value={20} size={44} /> },
              { value: "some", label: "A plant or two", hint: "You've kept a houseplant alive.", leading: <Enso value={47} size={44} /> },
              { value: "veg", label: "A few vegetables", hint: "Tomatoes or herbs, a season or two.", leading: <Enso value={75} size={44} /> },
              { value: "green-thumb", label: "I have a green thumb", hint: "Show me the details.", leading: <Enso value={94} size={44} /> },
            ]}
          />
        </div>
      </Frame>
    );

  // step === "plan"
  if (!today) return null;
  const name = session.kind === "account" ? (session.name ?? "") : "";
  return <FirstSeasonView draft={{ ...draft, name: draft.name || name }} today={today} onBegin={() => router.replace("/")} />;
}

function SunStep({ draft, change, next }: { draft: Draft; change: (p: Partial<Draft>) => void; next: () => void }) {
  const [tab, setTab] = useState<SpaceType>(draft.where[0] ?? "balcony");
  const tabs = draft.where.length > 1;
  return (
    <Frame step="sun" onSkip={next} action={<Button onClick={next}>Continue</Button>}>
      <Heading title="How much sun does the spot get?" />
      {tabs ? (
        <div className="px-8 pt-[18px]">
          <Tabs label="Your spaces" value={tab} onChange={setTab} panelId="sun-panel" tabs={draft.where.map((w) => ({ value: w, label: SPACE_NAMES[w] }))} />
        </div>
      ) : null}
      <div className="px-8 pt-2" {...(tabs ? { role: "tabpanel", id: "sun-panel", "aria-labelledby": tabId("sun-panel", tab) } : {})}>
        <ChoiceList
          key={tab}
          legend={`Sun on the ${SPACE_NAMES[tab].toLowerCase()}`}
          hideLegend
          variant="radio"
          value={draft.sun[tab] ? [draft.sun[tab]!] : []}
          onChange={([v]) => change({ sun: { ...draft.sun, [tab]: v } })}
          options={[
            { value: "full", label: "Full sun", hint: "6 hours or more of direct light. Sunny most of the day.", leading: SUN_DISC.full },
            { value: "part", label: "Part sun", hint: "3 to 6 hours. Only mornings, or only afternoons.", leading: SUN_DISC.part },
            { value: "shade", label: "Shade", hint: "Under 3 hours. Bright, but the sun rarely reaches it.", leading: SUN_DISC.shade },
          ]}
        />
      </div>
      <Hitokoto className="mx-8 mt-6">Not sure? Look at the spot at 10, at 1, and at 4 o&apos;clock. Count how many times the sun is on it.</Hitokoto>
    </Frame>
  );
}
