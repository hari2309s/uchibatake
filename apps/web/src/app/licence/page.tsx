import type { Metadata } from "next";
import { LicenceScreen } from "@/components/auth/licence";

export const metadata: Metadata = { title: "Your licence · Uchibatake" };

export default function Page() {
  return <LicenceScreen />;
}
