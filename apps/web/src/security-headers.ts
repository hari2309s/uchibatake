/*
 * Security headers on every response (next.config.ts headers()).
 *
 * Each phone keeps keys of the family's own in its storage: their AI key, their Home Assistant
 * token, the household key. The browser's rules here narrow what a page could do if a script
 * ever got in:
 * - scripts only from this site (none from anywhere else), no eval in production, no plugins,
 *   no <base> tag to redirect relative addresses, forms only post here;
 * - no other site may show the app in a frame (so no hidden "Delete my account" under a decoy);
 * - files are read as the type they're served as; addresses sent to other sites are cut to the origin.
 *
 * Inline scripts are still allowed: the pages are built ahead (Partial Prerendering), and
 * Next.js puts its own inline scripts in them, which a per-request nonce can't reach (Next.js
 * guide: content-security-policy, "Static vs Dynamic Rendering with CSP").
 *
 * Connections may go to any https address: the family picks their own AI provider and their own
 * home hub. Plain http only to this computer (Ollama on the family's own computer).
 */

export interface Where {
  /** `next dev`: its tools need eval and a socket, and the page itself is plain http. */
  dev: boolean;
  /** A Vercel preview deployment: its comments toolbar comes from vercel.live. */
  preview?: boolean;
}

export function contentSecurityPolicy({ dev, preview = false }: Where): string {
  const live = preview ? " https://vercel.live" : "";
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}${live}`,
    `style-src 'self' 'unsafe-inline'${live}`,
    `img-src 'self' blob: data:${preview ? " https://vercel.live https://vercel.com" : ""}`,
    `font-src 'self'${preview ? " https://vercel.live https://assets.vercel.com" : ""}`,
    // Plain http: this computer only (Ollama), however it's written; in development, any (the page is http too).
    `connect-src 'self' https: ${dev ? "http: ws:" : "http://localhost:* http://127.0.0.1:* http://[::1]:*"}${preview ? " wss://ws-us3.pusher.com" : ""}`,
    "media-src 'self' blob:",
    "worker-src 'self'",
    "manifest-src 'self'",
    `frame-src ${preview ? "https://vercel.live" : "'none'"}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export function securityHeaders(where: Where): { key: string; value: string }[] {
  return [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(where) },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    // The camera (pairing codes), location (onboarding) and Bluetooth (sensors), for this app only.
    { key: "Permissions-Policy", value: "camera=(self), geolocation=(self), bluetooth=(self), microphone=(), payment=(), usb=()" },
    ...(where.dev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000" }]),
  ];
}
