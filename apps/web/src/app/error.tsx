"use client";

import { useEffect } from "react";
import { Problem } from "@/components/ui/problem";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  // Counted only for a family who said yes to usage counts, with the error's type alone. Loaded only
  // now, so this screen still shows if what failed was loading code.
  useEffect(() => {
    import("@/lib/analytics").then((a) => a.reportError(error, "screen")).catch(() => undefined);
  }, [error]);
  return <Problem onRetry={reset} />;
}
