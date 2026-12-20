"use client";

import { ANALYTICS_ON, setConsent } from "@/lib/analytics";
import { useAsk } from "@/lib/use-analytics";
import { cn } from "@/components/ui/cn";
import { useOfflineMode } from "@/lib/offline-mode";

/**
 * Asks once, calmly, before any analytics (EU: consent first). Nothing is
 * recorded until "Yes"; "No thanks" is just as easy. Changeable in Settings.
 * It names everything a yes covers, the rough place too; a yes given before it
 * did is asked once more (lib/analytics readAsk), and keeps counting without
 * the place until then.
 */
export function ConsentNote({ className, floating = false }: { className?: string; floating?: boolean }) {
  const ask = useAsk();
  // Offline mode (the one-time licence): no analytics at all, so nothing to ask.
  const offline = useOfflineMode();
  if (!ANALYTICS_ON || offline || !ask) return null;
  return (
    <>
    {/* Floating over a page: room at the end, so nothing stays hidden under it until it's answered. */}
    {floating ? <div aria-hidden className="h-44" /> : null}
    <aside aria-label="Help improve Uchibatake" className={cn("rise flex flex-col gap-3 border-t border-rule bg-washi px-8 py-4", className)}>
      <p className="text-[16px] leading-normal text-ink-body">
        Help improve Uchibatake? We&apos;d count which screens and features are used, and the country and nearest city your connection comes from. Never your plants, notes, photos or address.{" "}
        <a href="/privacy" className="underline underline-offset-4">
          More
        </a>
      </p>
      <div className="flex gap-3">
        <button type="button" onClick={() => setConsent("no")} className="tap min-h-11 flex-1 rounded-[3px] border border-rule px-4 text-[16px]">
          No thanks
        </button>
        <button type="button" onClick={() => setConsent("yes")} className="tap min-h-11 flex-1 rounded-[3px] border border-ink px-4 text-[16px]">
          Yes, count
        </button>
      </div>
    </aside>
    </>
  );
}
