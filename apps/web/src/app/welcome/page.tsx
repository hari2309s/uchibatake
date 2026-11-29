import type { Metadata } from "next";
import { Landing } from "@/components/landing/landing";

export const metadata: Metadata = {
  title: "Uchibatake · Grow a little food for the people you love",
  description: "A balcony, a windowsill or a back garden is enough. Uchibatake tells you what can start now where you are, and the few small things to do today.",
};

/** The marketing page (its own page; the app stays at "/", and every way in leads there). */
export default function Page() {
  return (
    <>
      {/* Before first paint: the page's motion can play, so its parts may start hidden (see globals.css, Landing). */}
      <script dangerouslySetInnerHTML={{ __html: "if('IntersectionObserver' in window)document.documentElement.classList.add('lp-js')" }} />
      <Landing />
    </>
  );
}
