import { ServiceWorker } from "@/components/app/sw";

/** The app's own flows (onboarding, joining, pairing) keep the worker too: only the landing and privacy pages go without. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <ServiceWorker />
    </>
  );
}
