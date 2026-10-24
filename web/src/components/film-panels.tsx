"use client";

import { useState } from "react";
import { Check, Plus } from "@phosphor-icons/react";
import type { Film } from "@/lib/types";

import { collections, useCollections } from "@/lib/collections";

export const panel =
  "pop-in absolute bottom-full left-0 z-20 mb-4 w-[min(520px,90vw)] rounded-3xl bg-black/70 p-5 text-white ring-1 ring-white/15 backdrop-blur-2xl";

/** Where to keep a film: "My watchlist", which everyone has, then their own lists, then a way to start a new one. A film can be in several. */
export function ListPanel({ film, saved, onToggleSaved }: { film: Film; saved: boolean; onToggleSaved: () => void }) {
  const lists = Object.values(useCollections()).sort((a, b) => b.at - a.at);
  const [name, setName] = useState("");
  return (
    <div role="dialog" aria-label="Save to" className={panel}>
      <p className="mb-3 text-base font-light text-white/80">Save to</p>
      <ul className="mb-3 flex max-h-72 flex-col gap-1 overflow-y-auto">
        <li>
          <button type="button" aria-pressed={saved} onClick={onToggleSaved} className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-[15px] font-medium text-white hover:bg-white/10">
            <span>My watchlist</span>
            {saved && <Check size={16} weight="bold" className="text-white" />}
          </button>
        </li>
      </ul>
      {lists.length > 0 && (
        <ul className="mb-3 flex max-h-56 flex-col gap-1 overflow-y-auto border-t border-white/10 pt-3">
          {lists.map((l) => {
            const has = l.films.some((f) => f.id === film.id);
            return (
              <li key={l.id}>
                <button type="button" aria-pressed={has} onClick={() => collections.toggle(l.id, film)} className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-[15px] text-white/90 hover:bg-white/10">
                  <span className="truncate">{l.name}</span>
                  <span className="ml-3 text-sm tabular-nums text-white/45">{has ? <Check size={16} weight="bold" className="text-white" /> : l.films.length}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) {
            collections.create(name, film);
            setName("");
          }
        }}
        className="flex items-center gap-2 rounded-full bg-white/10 py-1.5 pl-5 pr-1.5 ring-1 ring-white/15 focus-within:ring-white/60"
      >
        <label htmlFor="new-list" className="sr-only">New list name</label>
        <input id="new-list" value={name} onChange={(e) => setName(e.target.value)} placeholder="New list, e.g. Rainy Sunday" maxLength={40} autoComplete="off" className="min-w-0 flex-1 bg-transparent py-2 text-[15px] text-white outline-none placeholder:text-white/45" />
        <button type="submit" aria-label="Create list" disabled={!name.trim()} className="grid size-9 place-items-center rounded-full bg-white text-black disabled:opacity-30">
          <Plus size={16} weight="bold" />
        </button>
      </form>
    </div>
  );
}
