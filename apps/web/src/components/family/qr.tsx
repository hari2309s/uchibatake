"use client";

import qrcode from "qrcode-generator";
import { useEffect, useMemo, useRef, useState } from "react";

/** A QR code, drawn as one SVG path in sumi on washi (with the quiet margin scanners need), and its text to copy. */
export function QrCode({ text, label }: { text: string; label: string }) {
  const { size, d } = useMemo(() => {
    const qr = qrcode(0, "L");
    qr.addData(text, "Byte");
    qr.make();
    const n = qr.getModuleCount();
    let path = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) path += `M${c + 4} ${r + 4}h1v1h-1z`;
    return { size: n + 8, d: path };
  }, [text]);
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col items-center gap-3">
      <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} className="w-full max-w-[320px] rounded-[4px]" shapeRendering="crispEdges">
        <rect width={size} height={size} fill="#FAF7F0" />
        <path d={d} fill="#1F1C19" />
      </svg>
      <details className="w-full text-[16px] text-ink-soft">
        <summary className="tap flex min-h-11 cursor-pointer items-center justify-center">Can&apos;t scan? Copy the code</summary>
        <textarea readOnly value={text} aria-label="The code, to copy" data-testid="code-text" className="mt-1 h-24 w-full rounded-[4px] border border-ink-faint bg-card p-2 font-mono text-[15px] text-ink" onFocus={(e) => e.currentTarget.select()} />
        <button
          type="button"
          className="tap min-h-11 underline underline-offset-4"
          onClick={() =>
            void navigator.clipboard?.writeText(text).then(
              () => setCopied(true),
              () => setCopied(false)
            )
          }
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </details>
    </div>
  );
}

/**
 * Scans a QR code with the back camera (jsQR, loaded only here: iPhone's browser has no code
 * reader of its own), or takes a pasted code. onCode says whether it took the code; if not,
 * the camera keeps looking.
 */
export function QrScan({ onCode, label }: { onCode: (text: string) => boolean | Promise<boolean>; label: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [camera, setCamera] = useState<"starting" | "on" | "off">("starting");
  const [pasted, setPasted] = useState("");
  const done = useRef(false);
  const onCodeRef = useRef(onCode);
  useEffect(() => {
    onCodeRef.current = onCode;
  }, [onCode]);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let frame = 0;
    let stopped = false;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("no camera");
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (stopped) return;
        const v = video.current!;
        v.srcObject = stream;
        await v.play();
        setCamera("on");
        const { default: jsQR } = await import("jsqr");
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
        const look = () => {
          if (stopped || done.current) return;
          if (v.videoWidth) {
            canvas.width = v.videoWidth;
            canvas.height = v.videoHeight;
            ctx.drawImage(v, 0, 0);
            const found = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: "dontInvert" });
            if (found?.data) {
              // Paused while the screen reads it; looking again if it wasn't the right code.
              done.current = true;
              void Promise.resolve(onCodeRef.current(found.data))
                .catch(() => false)
                .then((ok) => {
                  if (ok || stopped) return;
                  done.current = false;
                  frame = requestAnimationFrame(look);
                });
              return;
            }
          }
          frame = requestAnimationFrame(look);
        };
        frame = requestAnimationFrame(look);
      } catch {
        if (!stopped) setCamera("off");
      }
    })();
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div className="flex flex-col gap-4">
      <div className="relative aspect-square w-full max-w-[320px] self-center overflow-hidden rounded-[4px] border border-rule bg-card">
        <video ref={video} muted playsInline aria-label={label} className={camera === "on" ? "h-full w-full object-cover" : "hidden"} />
        {camera !== "on" ? (
          <p className="flex h-full items-center justify-center p-6 text-center text-[16px] text-ink-soft">
            {camera === "starting" ? "Opening the camera…" : "The camera isn't available here. Paste the code below instead."}
          </p>
        ) : null}
      </div>
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (pasted.trim()) onCodeRef.current(pasted.trim());
        }}
      >
        <label className="text-[16px] text-ink-soft" htmlFor="paste-code">
          Or paste a code
        </label>
        <textarea id="paste-code" value={pasted} onChange={(e) => setPasted(e.target.value)} className="h-20 w-full rounded-[4px] border border-ink-faint bg-card p-2 font-mono text-[15px] text-ink" />
        <button type="submit" className="tap min-h-11 self-start text-[16px] font-medium underline underline-offset-4">
          Use this code
        </button>
      </form>
    </div>
  );
}
