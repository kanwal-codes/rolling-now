"use client";

import { useEffect, useId, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { EASE } from "@/lib/motion";

/** A centred question over a blurred, dimmed page. Used before anything that cannot be undone. */
export function ConfirmDialog({ open, title, body, confirm, cancel = "Keep", danger, onConfirm, onCancel }: { open: boolean; title: string; body: string; confirm: string; cancel?: string; danger?: boolean; onConfirm: () => void; onCancel: () => void }) {
  const reduce = useReducedMotion();
  const id = useId();
  const client = useSyncExternalStore(() => () => {}, () => true, () => false); // portals need document, which the server does not have
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel]);
  if (!client) return null;
  // Rendered on the body: a parent that is mid-animation would otherwise become the box this "fixed" dialog is fixed to.
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[95] grid place-items-center bg-black/55 px-6 backdrop-blur-md"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
          onClick={onCancel}
        >
          <motion.div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={id}
            initial={reduce ? false : { opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.4, ease: EASE }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[440px] rounded-[28px] bg-surface/90 p-8 text-white shadow-[0_40px_120px_rgba(0,0,0,0.6)] ring-1 ring-white/15 backdrop-blur-2xl"
          >
            <h2 id={id} className="text-3xl font-light tracking-tight">{title}</h2>
            <p className="mt-3 text-[15px] font-light leading-relaxed text-white/60">{body}</p>
            <div className="mt-8 flex justify-end gap-3">
              <button type="button" autoFocus onClick={onCancel} className="rounded-full px-6 py-2.5 text-[15px] text-white/85 ring-1 ring-white/20 hover:bg-white/10">
                {cancel}
              </button>
              <button type="button" onClick={onConfirm} className={`rounded-full px-6 py-2.5 text-[15px] font-medium text-black ${danger ? "bg-danger" : "bg-white"}`}>
                {confirm}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
