"use client";

import { useRef, useState } from "react";
import { Check } from "@phosphor-icons/react";
import { gate } from "@/lib/gate";
import type { Film } from "@/lib/types";
import { levelOf, library, type Entry, type Level, type Meta } from "@/lib/library";
import { PopIcon } from "./pop-icon";
import { useDismiss } from "@/lib/use-dismiss";
import { ConfirmDialog } from "./confirm-dialog";
import { tile } from "./controls";
import { above, below, surface } from "./film-panels";
import { HeartBroken, HeartOne, HeartsTwo } from "./rating-icons";

const icon = (level: Level | null, size: number) =>
  level === "pass" ? <HeartBroken size={size} filled /> : level === "like" ? <HeartOne size={size} filled /> : level === "love" ? <HeartsTwo size={size} filled /> : <HeartOne size={size} />;

const OPTIONS: { level: Level; label: string; hint: string; Glyph: typeof HeartOne }[] = [
  { level: "pass", label: "Not for me", hint: "Fewer films like this", Glyph: HeartBroken },
  { level: "like", label: "Liked it", hint: "Fine, worth watching", Glyph: HeartOne },
  { level: "love", label: "Loved it", hint: "More films like this", Glyph: HeartsTwo },
];

/**
 * Two separate things. Seen is a switch: faint when you have not seen the film, filled when you have. The rating is one heart; pressing it opens three choices:
 * a broken heart (not for me), one heart (liked it) and two hearts (loved it). Liking or loving a film marks it seen, since you could not otherwise; "not for me"
 * does not, because you can pass on a film you never watched.
 */
export function YourTake({ film, entry, meta, compact, tiles, place = "above", onRate }: { film: Film; entry?: Entry; meta: Meta; compact?: boolean; tiles?: boolean; place?: "above" | "below"; onRate?: (level: Level) => void }) {
  const seen = !!entry?.watched;
  const level = levelOf(entry);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // Unmarking clears the diary for this film, so with more than one viewing in it we ask first.
  const [asking, setAsking] = useState(false);
  const viewings = entry?.viewings ?? 0;
  const toggleSeen = () => (seen && viewings > 1 ? gate.pass() && setAsking(true) : library.toggleWatched(film, meta));

  useDismiss(open, box, () => setOpen(false));
  const word = level ? OPTIONS.find((o) => o.level === level)!.label : "Rate";
  const pick = (l: Level) => {
    library.rate(film, l, meta);
    setOpen(false);
    onRate?.(l);
  };

  return (
    <>
      <button
        type="button"
        aria-pressed={seen}
        aria-label={seen ? "Seen" : "Mark as seen"}
        title={seen ? "You have seen this. Press to undo" : "Mark as seen"}
        onClick={toggleSeen}
        className={tiles ? tile(seen) : `flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-[15px] ring-1 backdrop-blur-md transition-colors ${compact ? "size-10" : "h-12 px-5"} ${seen ? "bg-white text-black ring-white" : "bg-transparent text-white/80 ring-white/25 hover:bg-white/10"}`}
      >
        <PopIcon on={seen}>
          <Check size={compact ? 17 : tiles ? 20 : 18} weight={seen ? "bold" : "regular"} />
        </PopIcon>
        {tiles ? <span>Seen</span> : !compact && (seen ? "Seen" : "Mark as seen")}
      </button>
      <ConfirmDialog
        open={asking}
        title="Remove from watched?"
        body={`Your diary has ${viewings} viewings of ${film.title}. All of them are removed.`}
        confirm="Remove"
        danger
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          library.toggleWatched(film, meta);
        }}
      />

      {/* As tiles, the three choices open as a row of their own under the tiles; elsewhere they float beside the heart. */}
      <div ref={box} className={tiles ? "contents" : "relative"}>
        {open && tiles && (
          <div role="menu" aria-label="Rate this film" className="order-last col-span-full flex gap-2">
            {OPTIONS.map((o) => (
              <button key={o.level} type="button" role="menuitemradio" aria-checked={level === o.level} onClick={() => pick(o.level)} className={`h-11 min-w-0 flex-1 rounded-full text-[14px] ${level === o.level ? "bg-white font-medium text-black" : "bg-white/10 text-white"}`}>
                {o.label}
              </button>
            ))}
          </div>
        )}
        {open && !tiles && (
          <div role="menu" aria-label="Rate this film" className={`${surface} ${place === "above" ? above : below} w-[min(300px,90vw)] !p-2`}>
            {OPTIONS.map((o) => {
              const on = level === o.level;
              return (
                <button
                  key={o.level}
                  type="button"
                  role="menuitemradio"
                  aria-checked={on}
                  onClick={() => pick(o.level)}
                  className={`flex w-full items-center gap-4 rounded-2xl px-4 py-3 text-left transition-colors ${on ? "bg-white text-black" : "text-white hover:bg-white/10"}`}
                >
                  <span className={`grid size-11 shrink-0 place-items-center rounded-full ${on ? "bg-black/10" : "bg-white/10"}`}>
                    <o.Glyph size={26} filled={on} />
                  </span>
                  <span>
                    <span className="block text-[15px] font-medium">{o.label}</span>
                    <span className={`block text-sm font-light ${on ? "text-black/60" : "text-white/50"}`}>{o.hint}</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={level === "pass" ? "Your rating: not for me" : level === "like" ? "Your rating: liked it" : level === "love" ? "Your rating: loved it" : "Rate this film"}
          title={level === "pass" ? "Not for me" : level === "like" ? "Liked it" : level === "love" ? "Loved it" : "Rate this film"}
          onClick={() => (open || gate.pass()) && setOpen((o) => !o)} // a signed-out visitor is asked to sign in before the choices
          className={tiles ? tile(!!level) : `grid place-items-center rounded-full ring-1 ${compact ? "size-10" : "h-12 min-w-12 px-3"} backdrop-blur-md transition-colors ${level ? "bg-white text-black ring-white" : "bg-white/10 text-white ring-white/15 hover:bg-white/20"}`}
        >
          <PopIcon on={!!level}>{icon(level, compact || tiles ? 20 : 24)}</PopIcon>
          {tiles && <span className="max-w-full truncate">{word}</span>}
        </button>
      </div>
    </>
  );
}
