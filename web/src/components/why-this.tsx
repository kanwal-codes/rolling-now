"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Info } from "@phosphor-icons/react";

/** A small "Why am I seeing this?" button beside a row's title. The popover gives the row's reason and the way to change what the picks are built from. */
export function WhyThis({ reason }: { reason: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), setOpen(false));
    window.addEventListener("pointerdown", down);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <span ref={box} className="relative inline-block align-middle">
      <button
        type="button"
        aria-label="Why am I seeing this?"
        title="Why am I seeing this?"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`grid size-8 place-items-center rounded-full transition-colors hover:bg-white/10 hover:text-white ${open ? "bg-white/10 text-white" : "text-white/45"}`}
      >
        <Info size={18} />
      </button>
      {open && (
        <div role="dialog" aria-label="Why am I seeing this?" className="absolute left-0 top-10 z-20 w-[300px] rounded-[16px] bg-surface p-5 text-left shadow-2xl ring-1 ring-white/15">
          <p className="text-sm font-normal text-white/50">Why am I seeing this?</p>
          <p className="mt-2 text-[15px] font-light leading-relaxed text-white/90">{reason}</p>
          <Link href="/preferences#learned" className="mt-4 inline-block text-[15px] text-white/70 underline decoration-white/25 underline-offset-4 hover:text-white">
            See and change what we have learned
          </Link>
        </div>
      )}
    </span>
  );
}
