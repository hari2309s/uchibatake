import { cn } from "./cn";

/** A short note after an action ("Saved.", "That didn't work just now…"), read out when it appears. Nothing when empty. */
export function StatusNote({ children, className }: { children?: React.ReactNode; className?: string }) {
  if (children === null || children === undefined || children === false || children === "") return null;
  return (
    <p role="status" className={cn("text-[16px] text-ink-soft", className)}>
      {children}
    </p>
  );
}
