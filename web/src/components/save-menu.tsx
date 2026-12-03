"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Plus } from "@phosphor-icons/react";
import type { Film } from "@/lib/types";
import { library, useLibrary, type Meta } from "@/lib/library";
import { useCollections } from "@/lib/collections";
import { gate } from "@/lib/gate";
import { PopIcon } from "./pop-icon";
import { ListPanel, above, below } from "./film-panels";

/**
 * Keeping a film: one button that opens "Save to", with My watchlist first and then the person's own lists. Used wherever a film can be saved, so it
 * works the same on the film page, the Discover banner and the Ask picks. "button" is the wide one with a label, "icon" the round one.
 */
export function SaveMenu({ film, meta, variant = "icon", place = "above", size = 48 }: { film: Film; meta?: Meta; variant?: "button" | "icon"; place?: "above" | "below"; size?: number }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const entry = useLibrary()[film.id];
  const saved = !!entry?.saved;
  const inList = Object.values(useCollections()).some((l) => l.films.some((f) => f.id === film.id));
  const kept = saved || inList;

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      setOpen(false);
    };
    document.addEventListener("pointerdown", down);
    window.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", down);
      window.removeEventListener("keydown", key, true);
    };
  }, [open]);

  // A signed-out visitor is asked to sign in straight away, rather than after choosing from a menu that cannot do anything for them.
  const toggle = () => (open || gate.pass()) && setOpen((o) => !o);
  const label = saved ? "On your watchlist" : inList ? "In your lists" : "Add to watchlist";
  return (
    <div ref={box} className="relative">
      {open && <ListPanel film={film} saved={saved} onToggleSaved={() => library.toggleSaved(film, meta)} place={place === "above" ? above : below} />}
      {variant === "button" ? (
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={toggle}
          className="flex h-12 items-center gap-2 whitespace-nowrap rounded-full bg-white px-7 text-[15px] font-medium text-black transition-transform active:scale-[0.98]"
        >
          <PopIcon on={kept}>{kept ? <Check size={18} weight="bold" /> : <Plus size={18} weight="bold" />}</PopIcon>
          {label}
        </button>
      ) : (
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={`${label}: ${film.title}`}
          title={label}
          onClick={toggle}
          style={{ width: size, height: size }}
          className={`grid place-items-center rounded-full ring-1 ring-white/15 backdrop-blur-md transition-colors ${kept ? "bg-white text-black" : "bg-white/10 text-white hover:bg-white/20"}`}
        >
          <PopIcon on={kept}>{kept ? <Check size={size > 44 ? 20 : 18} weight="bold" /> : <Plus size={size > 44 ? 20 : 18} />}</PopIcon>
        </button>
      )}
    </div>
  );
}
