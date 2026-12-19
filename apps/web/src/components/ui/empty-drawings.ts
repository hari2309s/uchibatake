import type { Stroke } from "./ink-drawing";

/*
 * The empty screens' ink drawings (EmptyState): each shows what's missing, drawn as the screen appears.
 * Same hand as the welcome page (landing/drawings.tsx). viewBox 0 0 200 140 unless said.
 */

export interface EmptyDrawing {
  label: string;
  viewBox: string;
  strokes: readonly Stroke[];
}

/** A space with nothing growing: an empty planter, a trowel stuck in the soil. */
export const EMPTY_PLANTER: EmptyDrawing = {
  label: "an empty planter with a trowel stuck in the soil",
  viewBox: "0 0 200 140",
  strokes: [
    ["M14 124 C 70 122, 130 126, 186 123", 1.6],
    ["M30 70 C 80 66, 120 68, 170 69", 2.2],
    ["M36 72 L42 122 C 80 124, 120 124, 158 121 L164 72", 2],
    ["M40 75 C 60 69, 80 79, 100 73 S 140 79, 160 73", 1.3],
    ["M70 96 L100 97", 1],
    ["M120 108 L144 107", 1],
    ["M123 74 C 120 64, 125 55, 134 52 C 141 57, 142 66, 139 74", 1.8],
    ["M131 60 L133 70", 1],
    ["M134 52 L138 40", 2],
    ["M138 41 L143 22", 3.6],
    ["M60 70 l1 0 M67 71 l1 0", 3],
  ],
};

/** The journal before its first page: an open notebook, a pencil across it. */
export const OPEN_NOTEBOOK: EmptyDrawing = {
  label: "an open notebook with a pencil across it",
  viewBox: "0 0 200 140",
  strokes: [
    ["M20 40 C 60 30, 90 34, 100 44 L100 120 C 90 110, 60 106, 20 116 Z", 1.8],
    ["M100 44 C 110 34, 140 30, 180 40 L180 116 C 140 106, 110 110, 100 120", 1.8],
    ["M34 58 C 54 54, 74 55, 88 60", 1],
    ["M34 72 C 54 68, 74 69, 88 74", 1],
    ["M34 86 C 50 83, 62 84, 70 87", 1],
    ["M118 98 L166 62", 2.4],
    ["M118 98 L111 106 L122 102", 1.6],
    ["M166 62 L171 58", 3.2],
  ],
};

/** The seed box before its first packet: a paper seed packet, a few seeds spilled. */
export const SEED_PACKET: EmptyDrawing = {
  label: "a paper seed packet with a few seeds spilled beside it",
  viewBox: "0 0 200 140",
  strokes: [
    ["M20 126 C 80 124, 140 128, 190 125", 1.4],
    ["M60 30 L130 22 L140 110 L70 118 Z", 2],
    ["M62 44 L131 36", 1.2],
    ["M101 94 C 101 82, 100 76, 102 68", 1.4],
    ["M102 74 C 95 72, 91 66, 91 60 C 97 62, 101 68, 102 74", 1.3],
    ["M102 72 C 109 68, 113 62, 113 56 C 107 58, 103 64, 102 72", 1.3],
    ["M150 115 C 150 111, 157 110, 157 114 C 157 118, 150 118, 150 115", 1.4],
    ["M163 108 C 163 104, 170 103, 170 107 C 170 111, 163 111, 163 108", 1.4],
    ["M139 122 C 139 118, 146 117, 146 121 C 146 125, 139 125, 139 122", 1.4],
  ],
};

/** No reminders today, the field resting: a bed under the moon. */
export const MOON_BED: EmptyDrawing = {
  label: "a quiet garden bed under the moon",
  viewBox: "0 0 200 140",
  strokes: [
    ["M10 124 C 70 122, 130 126, 190 123", 1.6],
    ["M30 124 L32 100 C 80 98, 120 98, 168 100 L170 124", 2],
    ["M40 100 C 50 90, 62 90, 72 100 M84 100 C 94 90, 106 90, 116 100 M128 100 C 138 90, 150 90, 160 100", 1.4],
    ["M150 22 C 138 26, 136 44, 150 50 C 140 52, 128 42, 130 30 C 132 22, 142 18, 150 22", 1.6],
    ["M60 30 L60 38 M56 34 L64 34", 1.2],
    ["M96 18 L96 24 M93 21 L99 21", 1.2],
  ],
};

/** No spaces yet: a seedling on a windowsill at night (the welcome page's own). viewBox 0 0 280 200. */
export const WINDOWSILL_EMPTY: EmptyDrawing = {
  label: "a pot with a seedling on a windowsill at night",
  viewBox: "0 0 280 200",
  strokes: [
    ["M40 14 L40 168", 1.8],
    ["M40 14 C 110 12, 180 15, 240 13", 1.8],
    ["M240 13 L242 168", 1.8],
    ["M140 14 L141 168", 1.4],
    ["M40 92 C 110 94, 180 91, 241 93", 1.4],
    ["M196 40 C 184 44, 182 62, 196 68 C 186 70, 174 60, 176 48 C 178 40, 188 36, 196 40", 1.4],
    ["M20 170 C 110 167, 190 172, 262 168", 2.2],
    ["M110 168 L104 130 C 124 128, 150 128, 170 130 L164 168", 2],
    ["M100 130 C 124 125, 150 125, 174 130", 2.2],
    ["M137 128 C 137 116, 136 108, 138 98", 1.6],
    ["M138 104 C 128 102, 120 94, 120 86 C 130 88, 136 96, 138 104", 1.5],
    ["M138 100 C 148 96, 156 88, 156 80 C 146 82, 140 90, 138 100", 1.5],
  ],
};
