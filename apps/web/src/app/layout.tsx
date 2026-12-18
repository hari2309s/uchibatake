import type { Metadata, Viewport } from "next";
import { fontClasses } from "./fonts";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: "Uchibatake",
  description: "Grow a little food for the people you love.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F4F0E6" },
    { media: "(prefers-color-scheme: dark)", color: "#161412" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={fontClasses} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="washi min-h-dvh antialiased">
        {/* Sumi: the brush edge for ink drawings and ensō (.ink in globals.css). A slow wobble
            moves the line off the vector, and a fine grain lifts a little ink, like a dry brush. */}
        <svg aria-hidden width="0" height="0" className="absolute">
          <filter id="sumi" x="-8%" y="-8%" width="116%" height="116%" colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="2" seed="7" result="wobble" />
            <feDisplacementMap in="SourceGraphic" in2="wobble" scale="2.6" xChannelSelector="R" yChannelSelector="G" result="line" />
            <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="1" seed="3" result="grain" />
            <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.1 1.55" result="dry" />
            <feComposite in="line" in2="dry" operator="in" />
          </filter>
        </svg>
        {children}
      </body>
    </html>
  );
}
