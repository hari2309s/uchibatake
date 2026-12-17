import { notFound } from "next/navigation";

/*
 * The dev pages (the UI kit, the on-device data view) are for building and testing the app: the
 * browser tests use them against a production build. On the live site (Vercel's production
 * deployment) they aren't there at all.
 */
export default function DevLayout({ children }: { children: React.ReactNode }) {
  if (process.env.VERCEL_ENV === "production") notFound();
  return children;
}
