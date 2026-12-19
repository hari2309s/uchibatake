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
 * Plays the page's drawings: [data-draw] (an ensō stroke, the hero's strokes), [data-spread] (the frost kanji)
 * and ink drawings (svg[data-scrub]) get "in" when 20% in view, once. Text doesn't move: it's simply there.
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
    // Ink drawings drawn on scroll need "in" only where scroll-driven animation isn't supported (globals.css).
    el.querySelectorAll("[data-draw],[data-spread],svg[data-scrub]").forEach((x) => io.observe(x));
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

/**
 * A real screen of the app: Sam & Rosie's demo field, taken by `pnpm welcome:shots` (public/welcome). The
 * page's light or dark decides which one shows (globals.css .shot-light / .shot-dark); the hidden one is
 * lazy, so it isn't loaded. Served as the files themselves (unoptimized), so the service worker can keep
 * them for offline.
 */
export function Shot({ name, alt, children }: { name: string; alt: string; children?: React.ReactNode }) {
  const img = "block h-auto w-full rounded-[24px] border border-rule";
  return (
    <figure className="relative m-0 mx-auto w-[300px] max-w-full flex-none">
      <Image unoptimized src={`/welcome/${name}-light.jpg`} alt={alt} width={390} height={844} className={cn("shot-light", img)} />
      <Image unoptimized src={`/welcome/${name}-dark.jpg`} alt={alt} width={390} height={844} className={cn("shot-dark", img)} />
      {children}
    </figure>
  );
}

export const Ring = ({ open = false }: { open?: boolean }) => <span className={cn("block flex-none rounded-full border-[1.5px] border-ink", open ? "h-9 w-9" : "h-[26px] w-[26px]")} />;
