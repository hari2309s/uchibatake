import { Suspense } from "react";
import { AppFrame } from "@/components/app/frame";
import { ServiceWorker } from "@/components/app/sw";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  // The frame reads the path (URL data), which needs a Suspense boundary under Cache Components.
  // The worker keeps every app page for offline use: registered here (and in onboarding, joining and
  // pairing), not on the landing or privacy page, so a visitor who only reads about the app doesn't
  // download all of it.
  return (
    <>
      <Suspense>
        <AppFrame>{children}</AppFrame>
      </Suspense>
      <ServiceWorker />
    </>
  );
}
