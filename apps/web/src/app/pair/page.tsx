import type { Metadata } from "next";
import { Suspense } from "react";
import { Redirect } from "@/components/app/redirect";
import { PairScreen } from "@/components/family/pair-screen";
import { DataProvider } from "@/lib/data/provider";

export const metadata: Metadata = { title: "Family phones · Uchibatake" };

/** Phone to phone (ADR-0003): outside the app frame, so a new phone can join before it has a field of its own. */
export default function Page() {
  return (
    <Suspense>
      <DataProvider fallback={<Redirect to="/" />}>
        <PairScreen />
      </DataProvider>
    </Suspense>
  );
}
