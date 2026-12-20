import type { Metadata } from "next";
import { BackBar } from "@/components/ui/bars";
import { Column } from "@/components/ui/shell";

export const metadata: Metadata = { title: "Privacy · Uchibatake" };

const LINES: [string, string][] = [
  ["Your field stays on your phone", "Spaces, plants, jobs, harvests, the journal, seeds, thermometer and sensor readings and photos are kept on this device (in the browser's own storage), one field per person. Signing in doesn't upload them."],
  ["Sharing between phones", "Only if you turn it on (Settings, or by inviting someone): your field is copied to our server (Supabase) so your other phones and the family you invite can open it. That includes your rough area (about a kilometre) and your place name. Photos and your street address are never uploaded. Deleting your account removes the shared copy if no one else is in it."],
  ["The kitchen list", "It's kept with your field, and goes where your field goes. When your field is shared through our server, each line of the list is locked on your phone with your family's key before it's sent, and our server refuses any that isn't: we can't read what's on it. The key travels in an invite link after the # (the part a browser never sends to a server), or from one family phone's screen to another's camera. There are no shop links, prices or ads in it, and nothing about it goes to a shop."],
  ["Signing in", "If you sign in, Supabase handles it (Google or an email link). They know your email address and name; nothing from your field is sent to them unless you turn on sharing."],
  ["Your location", "If you use your phone's location, it's rounded to about a kilometre first. That rough area is sent to OpenStreetMap to name your neighbourhood, and to Open-Meteo for your weather and 30 years of climate history. If you type a town instead, those words are sent to Open-Meteo to find it. On the welcome page, \"Try your own town\" works the same way: the words you type go to Open-Meteo, then the town's rough area for its climate history, and nothing is kept. We don't keep it on a server, unless you share your field: then the rough area goes with it, so the family's weather matches. Your street address never does."],
  ["Plant photos and your own AI key", "We run no AI and hold no AI keys. The plant photo check reads a photo only with an AI you choose in Settings › Plant photo check: your own key from OpenRouter, OpenAI, Anthropic, Google Gemini or Groq, or Ollama on your own computer. Your choice and key are kept on this phone: they aren't shared with your family's phones, put in Export my field, or sent to us. Saving a key asks that provider whether it's real and which models it can use. Then a photo you ask about goes from this phone straight to the provider (or your computer), with your key; it never passes through our server, and the provider's own rules apply. Other photos never leave your phone."],
  ["Notes", "Notes are made on your phone from your own field, and only after you allow them. If you're signed in and use the daily or weekly note, our server keeps this browser's push address and keys, linked to your account, with the time, the day of the week for a weekly note, your time zone and the last day it woke the phone. The wake-up carries nothing from your field."],
  ["Sensors", "Only if you add one. This phone reads it: from your home hub (Home Assistant), over your own connection, or by Bluetooth nearby. The hub's address and key stay on this phone. Readings are kept with your field, and reach the family's other phones only if sharing is on. A sensor's hour-by-hour readings are kept for 90 days, on your phones and our server; each night's coldest and warmest stay with your field for good. Nothing is ever switched on or off by the app."],
  ["Usage counts", "Only if you say yes (you're asked once, and can change it in Settings): which screens are opened, how long each was open and how far down it was read, and a few named actions like \u201cplant added\u201d or \u201csensor linked\u201d, with kinds and counts, never names, notes, photos, places, readings or your account. If something goes wrong (a screen can't be shown, or something the app does in the background fails), only the kind of problem (and our server's reference number for it) is sent, never what it says. They go through our server to PostHog in the EU, with a random id kept on this device. Addresses are sent without anything after the page name, and ids in them are blanked. Like any web request, it comes from your connection's address and says the browser type; from that address, PostHog works out the country and nearest city it comes from, so we can see where Uchibatake is used. That's never where your field is, nor your street address. If you said yes before the question mentioned the country and city, nothing about where is worked out until you say yes to it. Until you say yes, nothing is recorded."],
  ["Which features are on", "When a screen has a feature that can be switched on or off, the app asks PostHog (EU) which are on, with a random id (not kept, unless you said yes to usage counts) and the phone's time zone. Like any web request, it comes from your connection's address; nothing about you or your field goes with it. The answer (just which features are on) is kept on this phone, so it holds offline."],
  ["Family phones (phone to phone)", "Only if you pair phones. The codes the phones show each other hold your field's id, this phone's name, and how to reach it on your home network; the pairing code also holds a household key. They're shown only on your screens. To catch up, the two phones connect directly over your Wi-Fi, after each proves it has the key; nothing goes through our servers or anyone else's. A field file is locked with the key, so only a paired phone can open it; where it travels (AirDrop, Nearby Share, email) is up to you. Photos go when Include photos is ticked: it starts ticked for catching up on Wi-Fi, unticked for files. Your street address never goes."],
  ["The Offline licence", "Only if you use one. Switching it on sends the licence key and a code made from a random id for this phone (never the id itself) to our server, so it can count the phones a licence is on. The same two are sent again only if we change the key that signs switch-ons (the phone then asks for a new one by itself), and when you take the licence off with a connection, to free this phone's place. Otherwise it's checked on this phone, with no connection. About once a week, if the phone happens to be online, it asks our server whether the licence was refunded (the licence's id only). With a licence on, the app sends no usage counts, asks no one which features are on, and offers no sign-in, sharing or notes through our server. The weather still comes from Open-Meteo when there's a connection."],
  ["The share card", "Drawn on your phone. Nothing is uploaded unless you share it yourself."],
  ["Taking it with you", "Settings › Export my field gives you everything as a ZIP: a field.json (with every reading) and your photos."],
];

/** Plain statements, each true of the code. */
export default function Page() {
  return (
    <Column className="page-enter pb-10">
      <BackBar href="/settings" label="Settings" />
      <h1 className="px-8 pt-2 font-mincho text-[34px] font-normal">Privacy</h1>
      <dl className="flex flex-col px-8 pt-4">
        {LINES.map(([t, d], i) => (
          <div key={t} className="rise flex flex-col gap-1.5 border-t border-rule py-4 last:border-b" style={{ "--i": i } as React.CSSProperties}>
            <dt className="font-mincho text-[20px]">{t}</dt>
            <dd className="body-copy">{d}</dd>
          </div>
        ))}
      </dl>
    </Column>
  );
}
