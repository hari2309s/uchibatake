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
 * The page's light or dark decides which one shows. Each is a flow, played once, calmly, while it's in view
 * (Flow), then resting on its last frame. With reduced motion, or before the page's script runs, it's the
 * last frame as a still (globals.css .shot-light / .shot-dark; the hidden one is lazy, so it isn't loaded).
 * Served as the files themselves (unoptimized); the stills are kept for offline, the videos aren't (sw.ts).
 */
export function Shot({ name, alt, children }: { name: string; alt: string; children?: React.ReactNode }) {
  const motion = useMotionOk();
  const dark = useDark();
  return (
    <figure className="relative m-0 mx-auto flex w-[300px] max-w-full flex-none flex-col items-center gap-1">
      {motion ? (
        // Light or dark is its own recording: a change starts that one afresh.
        <Flow key={`${name}-${dark ? "dark" : "light"}`} file={`/welcome/${name}-${dark ? "dark" : "light"}`} alt={alt} />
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

/**
 * One recorded flow, played the way a person can follow it:
 * - It plays only while it's on screen: from when half of it is in view, held when it's mostly scrolled
 *   away or the tab is hidden, and carried on from there when it's back. So it's never played out of sight
 *   and missed; once it has ended it rests on its last frame, with "Play again".
 * - "Pause" while it plays (motion longer than five seconds can always be stopped); paused that way, it
 *   stays paused until "Play", wherever it's scrolled.
 * - It starts loading a little before it comes into view, so it starts on time.
 * - Played by itself, it offers no "Play" beforehand; with the phone's data saver on (nothing loads until
 *   asked) or if the browser won't start it, it waits for "Play".
 */
function Flow({ file, alt }: { file: string; alt: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  // The video's own events say what it's doing; these say why it might be stopped.
  const [state, setState] = useState<"ready" | "playing" | "held" | "paused" | "ended">("ready");
  // Only rendered in the browser (Shot shows the still until its script runs), so the browser can be asked here.
  const [byItself, setByItself] = useState(() => !(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData && "IntersectionObserver" in window);
  const inView = useRef(false);
  const pausedByYou = useRef(false);
  const holding = useRef(false);

  const start = (v: HTMLVideoElement) => {
    // Muted for sure, as browsers (Safari above all) let only a muted video start by itself.
    v.muted = true;
    // Refused (no autoplay here): it waits for "Play". Cut short by a newer load or pause: nothing to do.
    v.play().catch((e: Error) => e.name !== "AbortError" && setByItself(false));
  };
  const hold = (v: HTMLVideoElement) => {
    if (v.paused) return;
    holding.current = true;
    v.pause();
  };

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.defaultMuted = true;
    // Data saver on (nothing loads until asked), or no way to know it's in view: it waits for "Play".
    if (!byItself) return;
    // Ready before it's seen: loaded from a little way off, so it starts on time.
    const near = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        near.disconnect();
        v.preload = "auto";
        // Only if nothing has started it already (a load now would cut a start short).
        if (v.paused && v.readyState === 0) v.load();
      },
      { rootMargin: "600px 0px" }
    );
    // Half in view: it plays (or carries on). Under a quarter: it's held where it is.
    const seen = new IntersectionObserver(
      ([e]) => {
        if (e.intersectionRatio >= 0.5) {
          inView.current = true;
          if (!pausedByYou.current && !v.ended && v.paused && document.visibilityState === "visible") start(v);
        } else if (e.intersectionRatio < 0.25) {
          inView.current = false;
          hold(v);
        }
      },
      { threshold: [0, 0.25, 0.5] }
    );
    // Another tab or app in front: held; back, and still in view: carried on.
    const shown = () => {
      if (document.visibilityState === "hidden") hold(v);
      else if (inView.current && !pausedByYou.current && !v.ended && v.paused) start(v);
    };
    near.observe(v);
    seen.observe(v);
    document.addEventListener("visibilitychange", shown);
    return () => {
      near.disconnect();
      seen.disconnect();
      document.removeEventListener("visibilitychange", shown);
    };
    // Refused once (no autoplay here), it stops trying by itself and waits for "Play".
  }, [byItself]);

  const label = state === "playing" ? "Pause" : state === "ended" ? "Play again" : "Play";
  // Before it first plays by itself, there's nothing to press yet (the space stays, so nothing moves).
  const quiet = byItself && state === "ready";
  return (
    <>
      <video
        ref={ref}
        className={phone}
        width={390}
        height={844}
        poster={`${file}-start.jpg`}
        preload="none"
        muted
        playsInline
        aria-label={alt}
        onPlay={() => setState("playing")}
        onEnded={() => setState("ended")}
        onPause={(e) => {
          if (e.currentTarget.ended) return;
          setState(holding.current ? "held" : "paused");
          holding.current = false;
        }}
      >
        <source src={`${file}.mp4`} type="video/mp4" />
      </video>
      <button
        type="button"
        aria-hidden={quiet || undefined}
        tabIndex={quiet ? -1 : undefined}
        onClick={() => {
          const v = ref.current;
          if (!v) return;
          if (!v.paused) {
            pausedByYou.current = true;
            v.pause();
            return;
          }
          pausedByYou.current = false;
          if (v.ended) v.currentTime = 0;
          start(v);
        }}
        className={cn("min-h-11 px-3 text-[15px] text-ink-soft underline underline-offset-4", quiet && "invisible")}
      >
        {label}
      </button>
    </>
  );
}

export const Ring = ({ open = false }: { open?: boolean }) => <span className={cn("block flex-none rounded-full border-[1.5px] border-ink", open ? "h-9 w-9" : "h-[26px] w-[26px]")} />;
