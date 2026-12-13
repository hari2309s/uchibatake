/*
 * Screens for one plant, space, page, crop or recipe are one static page each, for every id:
 * "/plants/<id>" is served "/plants/item", and the screen reads the id from the address
 * (components/screens/routes.tsx). Nothing to ask the server per id, so they open at once,
 * and offline. This table is the only place those addresses are written: next.config.ts
 * turns it into rewrites, the service worker into its offline mapping (src/sw/sw.ts).
 * No imports, nothing browser-only: it runs in the Next config, the worker and tests.
 */

/** A part of the address: fixed words, an id (any value, except the given static pages), or one of a few views. */
type Part = string | { id: string; not?: string[] } | { view: string; of: string[] };

const id = (name: string, not?: string[]) => ({ id: name, not });
const view = (name: string, of: string[]) => ({ view: name, of });

export const ITEM_ROUTES: Part[][] = [
  ["add", id("crop"), view("step", ["start", "steps", "where"])],
  ["crops", id("id"), "how-to", id("slug")],
  ["crops", id("id")],
  ["journal", id("id", ["new", "seeds", "year"]), "edit"],
  ["journal", id("id", ["new", "seeds", "year"])],
  ["kid", id("id")],
  ["notice", id("id")],
  ["plants", id("id"), view("view", ["check", "edit", "end", "lost", "timeline"])],
  ["plants", id("id")],
  ["recipes", id("id")],
  ["spaces", id("id", ["new"]), view("view", ["check", "feed", "fish-care", "fish-end", "fish-feed", "fish-harvest", "fish-home", "grow", "settle", "sheltered", "winter-salads"])],
  ["spaces", id("id", ["new"])],
  ["today", id("id")],
];

/** The page that serves a route: ids become "item", views stay as they are. */
const destination = (parts: Part[], value: (p: Exclude<Part, string>) => string) =>
  "/" + parts.map((p) => (typeof p === "string" ? p : "id" in p ? "item" : value(p))).join("/");

/** next.config.ts's beforeFiles rewrites, in Next's path syntax. */
export function nextRewrites(): { source: string; destination: string }[] {
  return ITEM_ROUTES.map((parts) => ({
    source:
      "/" +
      parts
        .map((p) => (typeof p === "string" ? p : "id" in p ? (p.not?.length ? `:${p.id}((?!${p.not.map((n) => `${n}$`).join("|")})[^/]+)` : `:${p.id}`) : `:${p.view}(${p.of.join("|")})`))
        .join("/"),
    destination: destination(parts, (p) => `:${(p as { view: string }).view}`),
  }));
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The kept page for an address, by the same table: its own if it's an app page, else the one for its kind of screen. */
export function pageFor(pathname: string, appPages: readonly string[]): string | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (appPages.includes(path)) return path;
  for (const parts of ITEM_ROUTES) {
    const re = new RegExp(
      "^/" + parts.map((p) => (typeof p === "string" ? escape(p) : "id" in p ? `${p.not?.length ? `(?!(?:${p.not.map(escape).join("|")})$)` : ""}[^/]+` : `(${p.of.map(escape).join("|")})`)).join("/") + "$"
    );
    const m = path.match(re);
    if (!m) continue;
    let i = 1;
    return destination(parts, () => m[i++]);
  }
  return null;
}
