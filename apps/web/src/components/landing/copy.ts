/* The welcome page's words and numbers: prices by region, the FAQ, the demo's day. */

export const PRICES = {
  eu: { label: "EU €", field: ["€4.99", "€39"], plus: ["€8.99", "€69"], off: "€79", save: ["about €20", "about €38"], vat: "incl. VAT" },
  uk: { label: "UK £", field: ["£4.49", "£35"], plus: ["£7.99", "£59"], off: "£69", save: ["about £19", "about £37"], vat: "incl. VAT" },
  jp: { label: "Japan ¥", field: ["¥800", "¥5,900"], plus: ["¥1,400", "¥9,800"], off: "¥11,800", save: ["about ¥3,700", "about ¥7,000"], vat: "incl. tax" },
} as const;

export type Region = keyof typeof PRICES;

export const FAQ: [string, string][] = [
  ["Do I need a garden?", "No. A windowsill or one pot on a balcony is enough. Tell it the space you have and it suggests plants that suit it."],
  ["It's winter. Is it worth starting now?", "Yes, if you'd like to. Setting up takes a few minutes. It tells you what can start now where you live, and when the rest can; anything that has to wait gets a reminder in the app for the day it can start. Not ready at all? Put a day in your own calendar from \"Nothing growing yet?\" on this page."],
  ["Is this one more app to keep up with?", "It's meant to be light. It opens in your browser, and you can add it to your home screen: no app store, and no account needed to start. It sends no notes unless you turn them on in Settings. Then it's one short note a day, or once a week if you prefer, at the hour you choose, a warning on frost nights, and any reminders you set yourself, never in your quiet hours. Most days there are just a few small things to do."],
  ["What happens after the trial?", "Payments aren't open yet, so for now the app is free to use. When they open: 14 days of Field+ free, with no card asked for, so nothing is charged. After that, your field stays readable on your phone; choose Field, Field+ or Offline to keep adding to it."],
  ['What does "offline" mean exactly?', "Offline is a one-time purchase with no account and no subscription. Everything that runs on the phone is included. Family sharing is phone to phone: pair once by scanning a code; then, whenever the phones are together on the same Wi-Fi, one shows a code and the other scans it, and they catch up. Not on the same Wi-Fi? Send a field file. The plant photo check is included, with your own AI key. It doesn't include notes while the app is closed, or sharing away from home. Switching it on needs a connection once. After that it goes online only for the weather forecast and, now and then, to check the licence wasn't refunded; it never needs to."],
  ["Can my family share one field?", "Yes. With Field+, between phones anywhere. With Offline, phone to phone at home. Everyone gets a mark and their own small jobs, and children have a simple view."],
  ["Why do I need my own AI for the photo check?", "So we don't run any AI, and your photos never pass through us. Add a key from OpenRouter, OpenAI, Anthropic, Google Gemini or Groq in Settings (you can set a spending limit, and some models are free), or use a model on your own computer with Ollama, and the photo goes from your phone straight there. Your key stays on your phone, and you choose the model. Without one, the check still works from what you see."],
  ["Is my data sold?", "No. There are no ads and nothing is sold. Your field lives on your phone, sharing is your choice, and you can export everything as a ZIP."],
  ["Which countries is the advice for?", "Europe, the UK and Japan. The app is in English for now. Seasons and planting dates are worked out from 30 years of local temperatures. Where there's no source for your climate, the app says so instead of guessing. Every source is listed on \"Where our advice comes from\", linked at the foot of this page."],
  ["Can I cancel any time?", "Yes. When payments open, you'll cancel from settings, any time, and your field stays on your phone. The EU and UK 14-day right to cancel will be on the Refunds page, which opens with payments."],
  ["What's the difference between Field+ and Offline?", "Field+ is a subscription: sharing anywhere, and notes while the app is closed. Offline is paid once, with no account: sharing phone to phone at home, and no notes while closed. Both include the plant photo check, with your own AI key."],
];

export const JOBS: [string, string][] = [
  ["Water the windowsill basil", "the heating dries pots faster now; the top of the soil is dry to your fingertip."],
  ["Fleece over the lamb's lettuce before dark", "frost is likely tonight, about −1° by 5 am."],
  ["Pick kale for tonight", "a light frost makes it sweeter, and the lower leaves are ready."],
];

// The back garden's year (L05): something to pick April–October; a cold frame adds March, November and December.
export const OUT = [0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0].map(Boolean);

export const WITH_FRAME = [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1].map(Boolean);

// The page's day: 23 November, the tests' design day, late autumn and first frosts in Amsterdam. The app's
// screenshots (public/welcome, `pnpm welcome:shots`) are taken on it, so the page and its pictures agree.
export const DEMO_DAY = "11-23";

/**
 * What the Home screenshot shows, for screen readers. The forecast in it is the script's fixed one
 * (scripts/welcome-shots.mjs), so it reads the same at every retake: change both together.
 */
export const HOME_ALT = "The app's Home screen for Sam and Rosie's field in De Pijp, Amsterdam: late autumn, first frosts; in Japan, rainbows hide; grey and 7°, frost tonight down to −1°, so have the fleece ready before dark.";

export const DEMO_CROPS = ["garlic", "broad-beans", "kale", "leeks", "lambs-lettuce", "spinach", "strawberries", "rhubarb", "basil", "parsley"];
