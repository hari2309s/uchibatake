import Link from "next/link";
import { Button, buttonClass } from "./button";
import { brushDraw } from "./enso";
import type { EmptyDrawing } from "./empty-drawings";
import { InkDrawing } from "./ink-drawing";

/*
 * M18a–d empty states: a picture, one sentence, one action (MVP Flows). The
 * picture is an ink drawing of what's missing where one is given, else the
 * frame's own open ensō (a 140 px brush ring with a thin second stroke).
 */

function OpenEnso() {
  const outer = 2 * Math.PI * 57.4;
  const inner = 2 * Math.PI * 52.36;
  return (
    <svg width="140" height="140" aria-hidden className="block flex-none">
      <circle cx="70" cy="70" r="57.4" fill="none" stroke="var(--ink)" strokeWidth="8.4" strokeLinecap="round" style={{ ...brushDraw(295.7, outer, 150, 1100), transform: "rotate(-80deg)", transformOrigin: "70px 70px" }} />
      <circle cx="71.68" cy="68.32" r="52.36" fill="none" stroke="var(--ink)" strokeWidth="2.1" strokeLinecap="round" style={{ ...brushDraw(242.5, inner, 450, 1100), transform: "rotate(-70deg)", transformOrigin: "70px 70px", opacity: 0.4 }} />
    </svg>
  );
}

/**
 * The middle of every empty screen: its picture, centred, above its one sentence, centred. Every empty view
 * (these and the kitchen list's) is built from this, so the picture and the words always share one centre line.
 */
export function EmptyScene({ picture, line, lineClassName = "max-w-[280px] text-[20px] leading-[1.55]", fill = false }: { picture: React.ReactNode; line: React.ReactNode; lineClassName?: string; fill?: boolean }) {
  // `fill`: the scene fills a flex-1 box, and the picture takes the room the line leaves (globals.css .fit-room).
  return (
    <div className={`flex w-full flex-col items-center gap-[26px] text-center${fill ? " min-h-0 flex-1" : ""}`}>
      <div className={`flex w-full justify-center${fill ? " min-h-0 flex-1" : ""}`}>{picture}</div>
      <p className={`rise mx-auto font-mincho ${lineClassName}`} style={{ "--i": 3 } as React.CSSProperties}>
        {line}
      </p>
    </div>
  );
}

/**
 * `drawing`: an ink drawing of what's missing (ui/empty-drawings.ts), drawn as the screen appears, in place of
 * the ensō. Each empty screen has its own, so they don't all look the same.
 */
export function EmptyState({ line, action, href, onAction, top = 88, drawing }: { line: string; action: string; href?: string; onAction?: () => void; top?: number; drawing?: EmptyDrawing }) {
  return (
    <div className="flex flex-col items-center gap-[26px] px-8 text-center" style={{ paddingTop: top }}>
      <EmptyScene
        line={line}
        picture={
          drawing ? (
            <div className="w-[200px]">
              <InkDrawing label={drawing.label} viewBox={drawing.viewBox} strokes={drawing.strokes} />
            </div>
          ) : (
            <OpenEnso />
          )
        }
      />
      <div className="rise w-full" style={{ "--i": 4 } as React.CSSProperties}>
        {href ? (
          <Link href={href} className={buttonClass("primary", "md", "tap w-full")}>
            {action}
          </Link>
        ) : (
          <Button onClick={onAction} className="w-full">
            {action}
          </Button>
        )}
      </div>
    </div>
  );
}
