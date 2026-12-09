"use client";

import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { cn } from "@/components/ui/cn";
import { readSession, startDemo } from "@/lib/data/session";
import { useThemePref } from "@/lib/use-theme";
import { setMode, track } from "@/lib/analytics";

export const E = "cubic-bezier(.16,.84,.3,1)";

export const h2 = "font-mincho text-[clamp(30px,3.4vw,44px)] font-medium leading-[1.2] text-balance";

export const section = "mx-auto max-w-[1280px] border-t border-rule px-[clamp(20px,4vw,48px)] py-[clamp(56px,7vw,104px)]";

export const lead = "text-[18px] text-ink-soft text-pretty";

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Plays the page's motion: [data-rise], [data-draw] and [data-spread] get "in" when 20% in view, once. */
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
    el.querySelectorAll("[data-rise],[data-draw],[data-spread]").forEach((x) => io.observe(x));
    // Phones drift gently against the scroll (24px at most); not with reduced motion.
    const phones = [...el.querySelectorAll<HTMLElement>("[data-parallax]")];
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const vh = window.innerHeight;
        for (const p of phones) {
          const r = p.getBoundingClientRect();
          const t = (r.top + r.height / 2 - vh / 2) / vh;
          p.style.transform = `translateY(${Math.max(-24, Math.min(24, -t * 24)).toFixed(1)}px)`;
        }
      });
    };
    if (!reduced()) {
      onScroll();
      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("resize", onScroll, { passive: true });
    }
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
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

/** Rise with a stagger (n × 80 ms). */
export const rise = (n = 0) => ({ "data-rise": "", style: { "--d": n } as React.CSSProperties });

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

export function Phone({ children, label, className, group }: { children: React.ReactNode; label: string; className?: string; group?: boolean }) {
  return (
    <div data-parallax="" className="mx-auto flex-none">
      <div
        {...rise(2)}
        role={group ? "group" : "img"}
        aria-label={label}
        className={cn("relative flex w-[320px] max-w-full flex-col rounded-[38px] border border-rule bg-washi px-5 pb-[22px] pt-[18px] shadow-[0_30px_60px_-40px_rgba(31,28,25,.5)]", className)}
      >
        {children}
      </div>
    </div>
  );
}

export const Ring = ({ open = false }: { open?: boolean }) => <span className={cn("block flex-none rounded-full border-[1.5px] border-ink", open ? "h-9 w-9" : "h-[26px] w-[26px]")} />;
