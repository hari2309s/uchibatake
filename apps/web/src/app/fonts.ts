import localFont from "next/font/local";

/*
 * Shippori Mincho (headings, almanac, numerals) and Zen Kaku Gothic New (UI),
 * self-hosted and cut down to what the app shows (SIL Open Font License; see
 * fonts/OFL-*.txt). Each comes in two parts:
 *  - Latin (with accents, punctuation, arrows): preloaded, with size-matched
 *    fallbacks so text doesn't jump when it arrives.
 *  - Japanese: kana and the ~210 kanji in the app's own text (seals, notices,
 *    the 72 microseasons). Fetched only by pages that show Japanese.
 * Google's full Japanese fonts came with 730 @font-face rules (190 KB of
 * render-blocking CSS) for characters the app never uses.
 * To regenerate after adding kanji to the copy, see fonts/README.md.
 */

// The ranges are written out in each call: next/font only takes literal values.

export const mincho = localFont({
  variable: "--font-shippori",
  src: [
    { path: "./fonts/ShipporiMincho-Regular-latin.woff2", weight: "400" },
    { path: "./fonts/ShipporiMincho-Medium-latin.woff2", weight: "500" },
    { path: "./fonts/ShipporiMincho-Bold-latin.woff2", weight: "700" },
  ],
  display: "swap",
  adjustFontFallback: "Times New Roman",
  declarations: [{ prop: "unicode-range", value: "U+0000-024F, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0300-036F, U+2000-206F, U+20AC, U+2122, U+2190-2199, U+2212, U+2215, U+2248, U+2264-2265, U+2500, U+25CB, U+25CF, U+270E, U+2713, U+2715, U+FEFF, U+FFFD" }],
});

export const minchoJp = localFont({
  variable: "--font-shippori-jp",
  src: [
    { path: "./fonts/ShipporiMincho-Regular-jp.woff2", weight: "400" },
    { path: "./fonts/ShipporiMincho-Medium-jp.woff2", weight: "500" },
    { path: "./fonts/ShipporiMincho-Bold-jp.woff2", weight: "700" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+3000-30FF, U+4E00-9FFF, U+FF01-FF5E" }],
});

export const gothic = localFont({
  variable: "--font-zen-kaku",
  src: [
    { path: "./fonts/ZenKakuGothicNew-Regular-latin.woff2", weight: "400" },
    { path: "./fonts/ZenKakuGothicNew-Medium-latin.woff2", weight: "500" },
    { path: "./fonts/ZenKakuGothicNew-Bold-latin.woff2", weight: "700" },
  ],
  display: "swap",
  adjustFontFallback: "Arial",
  declarations: [{ prop: "unicode-range", value: "U+0000-024F, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0300-036F, U+2000-206F, U+20AC, U+2122, U+2190-2199, U+2212, U+2215, U+2248, U+2264-2265, U+2500, U+25CB, U+25CF, U+270E, U+2713, U+2715, U+FEFF, U+FFFD" }],
});

export const gothicJp = localFont({
  variable: "--font-zen-kaku-jp",
  src: [
    { path: "./fonts/ZenKakuGothicNew-Regular-jp.woff2", weight: "400" },
    { path: "./fonts/ZenKakuGothicNew-Medium-jp.woff2", weight: "500" },
    { path: "./fonts/ZenKakuGothicNew-Bold-jp.woff2", weight: "700" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+3000-30FF, U+4E00-9FFF, U+FF01-FF5E" }],
});

export const fontClasses = `${mincho.variable} ${minchoJp.variable} ${gothic.variable} ${gothicJp.variable}`;
