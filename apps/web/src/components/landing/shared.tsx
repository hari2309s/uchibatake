"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { cn } from "@/components/ui/cn";
import { readSession, startDemo } from "@/lib/data/session";
import { useThemePref } from "@/lib/use-theme";
import { setMode, track } from "@/lib/analytics";

export const E = "cubic-bezier(.16,.84,.3,1)";

export const h2 = "font-mincho text-[clamp(30px,3.4vw,44px)] font-medium leading-[1.2] text-balance";

// Sections are set apart by space (ma), not a rule over each one.
export const section = "mx-auto max-w-[1280px] px-[clamp(20px,4vw,48px)] py-[clamp(56px,7vw,104px)]";

export const lead = "text-[18px] text-ink-soft text-pretty";

/**
 * Plays the page's drawings: [data-draw] (an ensō stroke) and [data-spread] (the frost kanji) get "in" when
 * 20% in view, once. The ink drawings watch for themselves (ui/ink-drawing.tsx). Text doesn't move.
 */
export function useReveal(root: React.RefObject<HTMLElement | null>) {
  // Coming here within the app (no page load, so the page's script didn't run): hide before the first paint too.
  useLayoutEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    document.documentElement.classList.add("lp-js");
    return () => document.documentElement.classList.remove("lp-js");
  }, []);
  useEffect(() => {
    const el = root.current;
    if (!el || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          if (!e.isIntersecting) return;
          io.unobserve(e.target);
          e.target.classList.add("in");
        }),
      { threshold: 0.2 }
    );
    el.querySelectorAll("[data-draw],[data-spread]").forEach((x) => io.observe(x));
    return () => io.disconnect();
  }, [root]);
}

/** True once the element has been 20% in view (then it stays true). */
export function useSeen<T extends HTMLElement>(): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  // Without IntersectionObserver (very old browsers), everything shows at once.
  const [seen, setSeen] = useState(() => typeof window !== "undefined" && !("IntersectionObserver" in window));
  useEffect(() => {
    const el = ref.current;
    if (!el || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && (setSeen(true), io.disconnect()), { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, seen];
}

/** Is the page showing night washi right now (chosen, or the system's)? */
export function useDark(): boolean {
  const pref = useThemePref();
  const system = useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia("(prefers-color-scheme: dark)");
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia("(prefers-color-scheme: dark)").matches,
    () => false
  );
  return pref === "dark" || (pref === "system" && system);
}

/** "Look around a family's field": opens the demo in the app. */
export function DemoLink({ className }: { className?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      className={cn("tap flex min-h-11 items-center text-[17px] underline decoration-rule underline-offset-4 hover:decoration-ink", className)}
      onClick={async () => {
        // Someone with their own field (a guest or an account) isn't switched out of it: they go to their field.
        const own = readSession();
        if (own && own.kind !== "demo") return router.push("/");
        setBusy(true);
        try {
          await startDemo();
          setMode("demo");
          track("demo_opened", { from: "landing" });
          router.push("/");
        } catch {
          setBusy(false);
        }
      }}
    >
      Look around a family&apos;s field
    </button>
  );
}

/**
 * The ensō and the 畑 seal. The ensō draws, then the seal presses in with the
 * app's ink-press (and its bleed): in the header as the page opens, in the
 * footer when it scrolls into view.
 */
export function Logo({ size = 40 }: { size?: number }) {
  const [ref, seen] = useSeen<HTMLSpanElement>();
  return (
    <span ref={ref} aria-hidden className="relative flex-none" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox="0 0 104 104" className="block">
        <path data-draw="" style={{ "--delay": "200ms" } as React.CSSProperties} pathLength={1} d="M70 15 A42 42 0 1 1 24 22" fill="none" stroke="var(--ink)" strokeWidth="7" strokeLinecap="round" />
      </svg>
      <span
        className={cn("absolute -right-[5px] bottom-0 flex items-center justify-center rounded-[2px] bg-shu font-mincho leading-none text-on-ink", seen ? "ink-press" : "opacity-0")}
        // After the ensō has mostly drawn (200 ms + 1200 ms); the bleed follows 280 ms into the press.
        style={{ width: size * 0.5, height: size * 0.5, fontSize: Math.max(15, size * 0.38), animationDelay: "900ms, 1180ms" }}
      >
        畑
      </span>
    </span>
  );
}

const phone = "block h-auto w-full rounded-[24px] border border-rule";

/** Can this page play the flows? Not with reduced motion; not before the page's script runs (then: the still). */
function useMotionOk(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia("(prefers-reduced-motion: reduce)");
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false
  );
}

/**
 * A real screen of the app: Sam & Rosie's demo field, recorded by `pnpm welcome:shots` (public/welcome).
 * The page's light or dark decides which one shows. Each is a flow, played once, calmly, when it's mostly
 * in view, then resting on its last frame, with "Pause" while it plays (motion longer than five seconds
 * can always be stopped) and "Play again" after. With reduced motion, or before the page's script runs,
 * it's the last frame as a still (globals.css .shot-light / .shot-dark; the hidden one is lazy, so it isn't
 * loaded). With the phone's data saver on, it waits for "Play". Served as the files themselves
 * (unoptimized); the stills are kept for offline, the videos aren't (sw.ts).
 */
export function Shot({ name, alt, children }: { name: string; alt: string; children?: React.ReactNode }) {
  const motion = useMotionOk();
  return (
    <figure className="relative m-0 mx-auto flex w-[300px] max-w-full flex-none flex-col items-center gap-1">
      {motion ? (
        <Flow name={name} alt={alt} />
      ) : (
        <>
          <Image unoptimized src={`/welcome/${name}-light.jpg`} alt={alt} width={390} height={844} className={cn("shot-light", phone)} />
          <Image unoptimized src={`/welcome/${name}-dark.jpg`} alt={alt} width={390} height={844} className={cn("shot-dark", phone)} />
        </>
      )}
      {children}
    </figure>
  );
}

function Flow({ name, alt }: { name: string; alt: string }) {
  const dark = useDark();
  const file = `/welcome/${name}-${dark ? "dark" : "light"}`;
  const ref = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<"waiting" | "playing" | "paused" | "ended">("waiting");
  const play = () => {
    const v = ref.current;
    if (!v) return;
    if (v.ended) v.currentTime = 0;
    // Blocked (rare, for a muted video): it stays on its first frame, with "Play".
    v.play().then(
      () => setState("playing"),
      () => setState("paused")
    );
  };
  useEffect(() => {
    const v = ref.current;
    if (!v || !("IntersectionObserver" in window)) return;
    // The phone's data saver: nothing loads until asked.
    if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        v.play().then(
          () => setState("playing"),
          () => setState("paused")
        );
      },
      { threshold: 0.6 }
    );
    io.observe(v);
    return () => io.disconnect();
    // A new scheme is a new video (keyed below): watched again from the start.
  }, [file]);
  const label = state === "playing" ? "Pause" : state === "ended" ? "Play again" : "Play";
  return (
    <>
      <video
        key={file}
        ref={ref}
        className={phone}
        width={390}
        height={844}
        poster={`${file}-start.jpg`}
        preload="none"
        muted
        playsInline
        aria-label={alt}
        onEnded={() => setState("ended")}
        onPause={() => setState((s) => (s === "playing" ? "paused" : s))}
      >
        <source src={`${file}.mp4`} type="video/mp4" />
      </video>
      <button
        type="button"
        onClick={() => {
          if (state === "playing") ref.current?.pause();
          else play();
        }}
        className="min-h-11 px-3 text-[15px] text-ink-soft underline underline-offset-4"
      >
        {label}
      </button>
    </>
  );
}

export const Ring = ({ open = false }: { open?: boolean }) => <span className={cn("block flex-none rounded-full border-[1.5px] border-ink", open ? "h-9 w-9" : "h-[26px] w-[26px]")} />;
