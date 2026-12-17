import type { Source } from "@uchibatake/content";

/**
 * Where a fish fact comes from, as links. "sentence": its own line under a section ("From A, B
 * and C."); "list": inline beside a fact ("From: A · B").
 */
export function Sources({ items, as = "sentence" }: { items: readonly Pick<Source, "title" | "url">[]; as?: "sentence" | "list" }) {
  const links = items.map((s, k) => (
    <span key={s.url}>
      {k ? (as === "list" ? " · " : k === items.length - 1 ? " and " : ", ") : null}
      <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
        {s.title}
      </a>
    </span>
  ));
  if (as === "list")
    return (
      <span className="text-[15px] text-ink-soft">
        From: {links}
      </span>
    );
  return (
    <p className="px-8 pt-6 text-[15px] leading-[1.5] text-ink-soft">
      From {links}.
    </p>
  );
}
