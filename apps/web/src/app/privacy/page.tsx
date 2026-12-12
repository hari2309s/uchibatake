import type { Metadata } from "next";
import { BackBar } from "@/components/ui/bars";
import { Column } from "@/components/ui/shell";

export const metadata: Metadata = { title: "Privacy · Uchibatake" };

const LINES: [string, string][] = [
  ["Your field stays on your phone", "Spaces, plants, jobs, harvests, the journal, seeds, thermometer and sensor readings and photos are kept on this device (in the browser's own storage), one field per person. Signing in doesn't upload them."],
  ["Sharing between phones", "Only if you turn it on (Settings, or by inviting someone): your field is copied to our server (Supabase) so your other phones and the family you invite can open it. That includes your rough area (about a kilometre) and your place name. Photos and your street address are never uploaded. Deleting your account removes the shared copy if no one else is in it."],
  ["Signing in", "If you sign in, Supabase handles it (Google or an email link). They know your email address and name; nothing from your field is sent to them unless you turn on sharing."],
  ["Your location", "If you use your phone's location, it's rounded to about a kilometre first. That rough area is sent to OpenStreetMap to name your neighbourhood, and to Open-Meteo for your weather and 30 years of climate history. If you type a town instead, those words are sent to Open-Meteo to find it. We don't keep it on a server, unless you share your field: then the rough area goes with it, so the family's weather matches. Your street address never does."],
  ["Your own AI key", "Only if you add one (Settings › Plant photo check). The key is kept on this phone: it isn't shared with your family's phones, put in Export my field, or sent to us. Saving it asks OpenRouter whether the key is real. Then a photo you ask about goes from this phone straight to OpenRouter, with your key; it doesn't pass through our server, and their own rules apply. Other photos never leave your phone."],
  ["Plant photos", "Only if you ask us to look at one (without your own key), that photo is sent through our server to an AI service (Groq or OpenRouter) to read it. We don't keep it; their own rules apply. Other photos never leave your phone. So no one can use up the service, our server counts looks per internet address: it keeps a scrambled code made from the address (never the address itself) and the count, deleted within the hour."],
  ["Notes", "Notes are made on your phone from your own field, and only after you allow them. If you're signed in and use the daily or weekly note, our server keeps this browser's push address and keys, linked to your account, with the time, the day of the week for a weekly note, your time zone and the last day it woke the phone. The wake-up carries nothing from your field."],
  ["Sensors", "Only if you add one. This phone reads it: from your home hub (Home Assistant), over your own connection, or by Bluetooth nearby. The hub's address and key stay on this phone. Readings are kept with your field, and reach the family's other phones only if sharing is on. Nothing is ever switched on or off by the app."],
  ["Usage counts", "Only if you say yes (you're asked once, and can change it in Settings): which screens are opened, and a few named actions like \u201cplant added\u201d or \u201csensor linked\u201d, with kinds and counts, never names, notes, photos, places, readings or your account. They go through our server to PostHog in the EU, with a random id kept on this device. Addresses are sent without anything after the page name, and ids in them are blanked. Like any web request, it carries the browser type and the connection's rough location. Until you say yes, nothing is recorded."],
  ["Which features are on", "When a screen has a feature that can be switched on or off, the app asks PostHog (EU) which are on, with a random id (not kept, unless you said yes to usage counts) and the phone's time zone. Nothing about you or your field goes with it. The answer (just which features are on) is kept on this phone, so it holds offline."],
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
