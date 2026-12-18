import type { Source } from "./crops/types.ts";

/*
 * K05 もったいない: what to do with what a family can't eat this week, by crop. Freezing, as the US
 * National Center for Home Food Preservation gives it (from "So Easy to Preserve", 6th ed., University
 * of Georgia Extension), in plain words: only their steps and times, nothing added. "Blanch" is said
 * as what it is: into boiling water, then cold. Their 1/2-inch headspace (or an amount they don't give)
 * is "a little room at the top"; tomatoes' 1 inch is said as about 2.5 cm.
 *
 * A crop not here gets no tip (cucumbers: NCHFP gives no way to freeze them). When unsure, say less.
 */

export interface UseItUp {
  /** One or two sentences, for the もったいない note. */
  tip: string;
  source: Source;
}

const nchfp = (page: string, title: string): Source => ({ title: `National Center for Home Food Preservation: ${title}`, url: `https://nchfp.uga.edu/how/freeze/${page}/` });

const BEANS = nchfp("vegetable/freezing-beans-green-snap-or-wax", "Freezing green, snap or wax beans");
const GREENS = nchfp("vegetable/freezing-greens-including-spinach", "Freezing greens, including spinach");
const HERBS = nchfp("vegetable/freezing-fresh-herbs", "Freezing fresh herbs");

const beans: UseItUp = {
  // "Wash in cold water, snip and cut into 2 to 4-inch lengths. Water blanch 3 minutes. Cool promptly, drain and package, leaving 1/2-inch headspace."
  tip: "Freeze what you can't eat this week: cut them into short lengths, put them in boiling water for 3 minutes, then straight into cold water. Drain, and freeze in bags or tubs with a little room at the top.",
  source: BEANS,
};

const greens: UseItUp = {
  // "Wash thoroughly and cut off woody stems. Water blanch … all other greens 2 minutes. Cool, drain and package, leaving 1/2-inch headspace."
  tip: "Freeze what you can't eat this week: cut off the woody stems, put the leaves in boiling water for 2 minutes, then into cold water. Drain, and freeze with a little room at the top.",
  source: GREENS,
};

const herbs: UseItUp = {
  // "Wash, drain and pat dry … Wrap a few sprigs or leaves in freezer wrap and place in a freezer bag." "These can be chopped and used in cooked dishes … not suitable for garnish."
  tip: "Wash and pat dry what you can't use this week, wrap a few sprigs at a time and freeze them in a bag. Chop them into cooked dishes later: they go limp, so not for the top of a plate.",
  source: HERBS,
};

export const USE_IT_UP: Readonly<Record<string, UseItUp>> = {
  courgette: {
    // Grated, for baking: "Wash and grate. Steam blanch in small quantities 1 to 2 minutes until translucent. Pack in measured amounts … Cool by placing the containers in cold water." "If watery when thawed, discard the liquid."
    tip: "Grate what you can't eat this week and steam it a little at a time for 1 to 2 minutes, until it looks see-through. Pack it in measured amounts, cool the tubs in cold water and freeze for baking, pouring off any water when it thaws.",
    source: nchfp("vegetable/freezing-summer-squash", "Freezing summer squash"),
  },
  "french-beans": beans,
  "runner-beans": beans,
  kale: greens,
  chard: greens,
  spinach: greens,
  peppers: {
    // Without heating: "Wash, cut out stems, cut in half and remove seeds. If desired, cut into 1/2-inch strips or rings." "Package raw, leaving no headspace." "Good for use in uncooked foods … or in cooked foods."
    tip: "Freeze what you can't eat this week raw: cut out the stems and seeds, halve them or cut them into strips, and pack them in a bag. They're good in uncooked dishes as well as cooked.",
    source: nchfp("vegetable/freezing-bell-or-sweet-peppers", "Freezing bell or sweet peppers"),
  },
  "garden-pea": {
    // "Wash and shell; water blanch 1 1/2 minutes, cool and drain. Package, leaving 1/2-inch headspace."
    tip: "Shell what you can't eat this week, put the peas in boiling water for a minute and a half, then into cold water. Drain, and freeze with a little room at the top.",
    source: nchfp("vegetable/freezing-green-peas", "Freezing green peas"),
  },
  "sugar-snap": {
    // "Remove stems, blossom ends and any strings. Leave whole. Water blanch 1 1/2 minutes for small pods; 2 minutes for large pods." "If the peas have started to develop, follow the directions for green beans."
    tip: "Freeze what you can't eat this week whole: take off the stems, ends and strings, put them in boiling water for a minute and a half (2 minutes for big pods), then into cold water. Drain, and freeze with a little room at the top.",
    source: nchfp("vegetable/freezing-edible-pea-pods", "Freezing edible pea pods"),
  },
  broccoli: {
    // "Split lengthwise so flowerets are no more than 1 1/2 inches across. Water blanch 3 minutes … Cool promptly, drain and package, leaving no headspace."
    tip: "Freeze what you can't eat this week: split it into small florets, about 4 cm across, put them in boiling water for 3 minutes, then into cold water. Drain, and pack them in a bag.",
    source: nchfp("vegetable/freezing-broccoli", "Freezing broccoli"),
  },
  tomatoes: {
    // "Dip in boiling water for 30 seconds to loosen skins. Core and peel. Freeze whole or in pieces … leaving 1-inch headspace." "Use only for cooking or seasoning as tomatoes will not be solid when thawed."
    tip: "Dip what you can't eat this week in boiling water for 30 seconds, then peel and core them. Freeze them whole or in pieces, leaving about 2.5 cm at the top. Thawed, they're soft: for cooking only.",
    source: nchfp("vegetable/freezing-tomatoes", "Freezing tomatoes"),
  },
  strawberries: {
    // "Wash and remove caps." "Add 3/4 cup sugar to 1 quart (1 1/3 pounds) strawberries and mix thoroughly. Stir until most of the sugar is dissolved or let stand for 15 minutes."
    tip: "Wash and hull what you can't eat this week, stir in about 150 g of sugar for every 600 g of berries, and leave it 15 minutes to dissolve. Then freeze them in tubs with a little room at the top.",
    source: nchfp("fruits/freezing-strawberries", "Freezing strawberries"),
  },
  basil: herbs,
  parsley: herbs,
  coriander: herbs,
  mint: herbs,
  chives: herbs,
  thyme: herbs,
};

/** K05: the tip for a crop, or undefined (nothing said). */
export const keepingTip = (cropId: string): UseItUp | undefined => (Object.hasOwn(USE_IT_UP, cropId) ? USE_IT_UP[cropId] : undefined);

/** Who a tip's source is from, for the line under it: "National Center for Home Food Preservation". */
export const sourceBy = (s: Source): string => s.title.split(":")[0];
