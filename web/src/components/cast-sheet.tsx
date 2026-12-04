"use client";

import Image from "next/image";
import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { X } from "@phosphor-icons/react";
import type { FilmDetail, Person } from "@/lib/types";
import { EASE } from "@/lib/motion";

/** How many people the film page shows up front, on every screen size. The rest are one tap away in the full cast sheet. */
export const STARRING = 6;

const initials = (name: string) => name.split(" ").map((w) => w[0]).slice(0, 2).join("");

/** One person: a photo, a name and what they played or did. Opens their filmography. */
export function PersonRow({ p, go, large }: { p: Person; go: (href: string) => void; large?: boolean }) {
  return (
    <a href={`/person/${p.id}`} onClick={(e) => { e.preventDefault(); go(`/person/${p.id}`); }} className="group flex items-center gap-4">
      <span className={`relative grid shrink-0 place-items-center overflow-hidden rounded-full bg-white/10 text-sm text-white/50 ring-1 ring-white/20 ${large ? "size-14" : "size-12"}`}>
        {p.photo ? <Image src={p.photo} alt="" fill sizes="56px" className="object-cover" /> : initials(p.name)}
      </span>
      <span className="min-w-0">
        <span className={`block truncate group-hover:underline group-hover:decoration-white/30 group-hover:underline-offset-4 ${large ? "text-lg" : "text-base"} text-white/90`}>{p.name}</span>
        <span className="block truncate text-sm font-light text-white/55">{p.role}</span>
      </span>
    </a>
  );
}

/** The button under the first few people. Shown only when there is more to see. */
export function FullCastButton({ detail, onOpen }: { detail: FilmDetail; onOpen: () => void }) {
  const total = detail.cast.length + (detail.crew?.length ?? 0);
  if (total <= STARRING) return null;
  return (
    <button type="button" onClick={onOpen} className="mt-7 rounded-full px-5 py-2.5 text-[15px] text-white/85 ring-1 ring-white/25 hover:bg-white/10">
      Full cast &amp; crew <span className="ml-1 tabular-nums text-white/50">{total}</span>
    </button>
  );
}

/** A glass sheet over the film page, with the film's name and a heading. Escape, the cross or a tap outside closes it. */
export function Sheet({ open, kicker, title, label, narrow, onClose, children }: { open: boolean; kicker?: string; title: ReactNode; label: string; narrow?: boolean; onClose: () => void; children: ReactNode }) {
  const reduce = useReducedMotion();
  const client = useSyncExternalStore(() => () => {}, () => true, () => false); // portals need document, which the server does not have
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), onClose()); // closes the sheet, not the film behind it
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [open, onClose]);
  if (!client) return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[70] grid place-items-end bg-black/55 backdrop-blur-md sm:place-items-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
          onClick={onClose}
          onWheel={(e) => e.stopPropagation()} // the film behind must not scroll while the sheet is open
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={label}
            initial={reduce ? false : { opacity: 0, y: 40, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: 24 }}
            transition={{ duration: 0.45, ease: EASE }}
            onClick={(e) => e.stopPropagation()}
            className={`flex max-h-[88dvh] w-full ${narrow ? "max-w-[480px]" : "max-w-[980px]"} flex-col overflow-hidden rounded-t-[28px] bg-surface/90 text-white shadow-[0_40px_120px_rgba(0,0,0,0.6)] ring-1 ring-white/15 backdrop-blur-2xl sm:rounded-[28px]`}
          >
            <header className="flex items-start justify-between gap-6 px-8 pb-5 pt-7">
              <div className="min-w-0">
                {kicker && <p className="text-sm font-normal text-white/55">{kicker}</p>}
                <h2 className={`mt-1 ${narrow ? "text-xl leading-7" : "text-4xl font-extralight tracking-tight"}`}>{title}</h2>
              </div>
              <button type="button" autoFocus aria-label="Close" onClick={onClose} className="grid size-11 shrink-0 place-items-center rounded-full bg-white/10 ring-1 ring-white/15 hover:bg-white/20">
                <X size={18} weight="bold" />
              </button>
            </header>
            <div className="overflow-y-auto overscroll-contain px-8 pb-10">
              {children}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** Every cast and key crew member, grouped. */
export function CastSheet({ open, detail, go, onClose }: { open: boolean; detail: FilmDetail; go: (href: string) => void; onClose: () => void }) {
  const crew = detail.crew ?? [];
  return (
    <Sheet open={open} kicker={detail.title} title="Cast &amp; crew" label={`Cast and crew of ${detail.title}`} onClose={onClose}>
      <h3 className="mb-5 text-sm font-normal text-white/55">Cast</h3>
      <ul className="grid grid-cols-1 gap-x-10 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
        {detail.cast.map((p) => (
          <li key={p.id + p.role}>
            <PersonRow p={p} go={go} />
          </li>
        ))}
      </ul>
      {crew.length > 0 && (
        <>
          <h3 className="mb-5 mt-12 text-sm font-normal text-white/55">Crew</h3>
          <ul className="grid grid-cols-1 gap-x-10 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
            {crew.map((p) => (
              <li key={p.id + p.role}>
                <PersonRow p={p} go={go} />
              </li>
            ))}
          </ul>
        </>
      )}
    </Sheet>
  );
}
