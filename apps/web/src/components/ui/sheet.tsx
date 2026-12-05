"use client";

import { useEffect, useId, useRef } from "react";
import { CloseButton } from "./bars";

/**
 * Bottom sheet (06a/06b, M03, M17b-style confirmations). A native <dialog>
 * opened modally, so focus is trapped and Esc closes it. Washi surface with
 * an 18px top radius and a grab handle; the page dims behind it.
 */
export function Sheet({ open, onClose, title, eyebrow, children, hideClose, backCloses = true }: { open: boolean; onClose: () => void; title: string; eyebrow?: string; children: React.ReactNode; hideClose?: boolean; backCloses?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const openRef = useRef(open);
  const onCloseRef = useRef(onClose);
  const key = useId();

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    openRef.current = open;
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  // The phone's Back closes the drawer rather than leaving the screen: opening adds a history
  // step (same address); Back pops it and closes; closing any other way steps back over it.
  // A drawer opened at its own address (/journal/new) already has that step: no extra one.
  useEffect(() => {
    if (!open || !backCloses) return;
    window.history.pushState({ ...(window.history.state ?? {}), uchiSheet: key }, "");
    let popped = false;
    const onPop = () => {
      popped = true;
      if (openRef.current) onCloseRef.current();
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      if (!popped && window.history.state?.uchiSheet === key) window.history.back();
    };
  }, [open, key, backCloses]);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={() => {
        // Only report closes the parent didn't ask for (it already knows about those).
        if (openRef.current) onClose();
      }}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        // A click on the backdrop (the dialog element itself, outside the panel) closes it.
        if (e.target === e.currentTarget) onClose();
      }}
      className="washi fixed inset-x-0 bottom-0 top-auto m-0 mx-auto max-h-[88dvh] w-full max-w-[480px] overflow-y-auto rounded-t-[18px] p-0 text-ink backdrop:bg-scrim"
    >
      <div className="flex min-h-full flex-col">
        <div className="flex justify-center pt-2" aria-hidden>
          <span className="h-1 w-10 rounded-[2px] bg-rule-strong" />
        </div>
        <div className="flex items-center justify-between pl-8 pr-5 pt-3">
          <div className="flex flex-col gap-1">
            {eyebrow ? <span className="text-[15px] uppercase tracking-[.16em] text-ink-soft">{eyebrow}</span> : null}
            <h2 className="font-mincho text-[28px] font-normal">{title}</h2>
          </div>
          {hideClose ? null : <CloseButton onClick={onClose} />}
        </div>
        {children}
      </div>
    </dialog>
  );
}

/**
 * Close a drawer, then move to another page. Closing steps back over the drawer's history
 * entry, and that step lands after an immediate push, undoing it, so the move waits for it.
 */
export function closeThen(close: () => void, go: () => void): void {
  if (typeof window === "undefined" || !window.history.state?.uchiSheet) {
    close();
    go();
    return;
  }
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    window.removeEventListener("popstate", finish);
    go();
  };
  window.addEventListener("popstate", finish);
  // If the step back never comes (the drawer was already gone), go anyway.
  setTimeout(finish, 600);
  close();
}
