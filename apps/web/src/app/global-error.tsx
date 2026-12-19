"use client";

import { useEffect } from "react";
import { Problem } from "@/components/ui/problem";
import { THEME_SCRIPT } from "@/lib/theme";
import { fontClasses } from "./fonts";
import "./globals.css";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  // As app/error.tsx: only after a yes, the error's type alone.
  useEffect(() => {
    import("@/lib/analytics").then((a) => a.reportError(error, "whole_app")).catch(() => undefined);
  }, [error]);
  return (
    <html lang="en" className={fontClasses} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="washi min-h-dvh antialiased">
        <Problem onRetry={reset} />
      </body>
    </html>
  );
}
