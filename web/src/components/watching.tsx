"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { Eye } from "@phosphor-icons/react";
import { dayAndTime, dayName } from "@/lib/dates";
import { levelOf, library, isWatching, unanswered, LEVELS, useLibrary, type Entry, type Level, type Meta } from "@/lib/library";
import { displayName, type WatchingNow } from "@/lib/social-types";
import type { Film } from "@/lib/types";
import { useFriendsWatching, useNow } from "@/lib/use-watching";
import { Sheet } from "./cast-sheet";
import { tile } from "./controls";
import { PopIcon } from "./pop-icon";
import { Avatar } from "./profile-menu";
import { h2, panel, primary, secondary } from "./social";
import { useSyncStatus } from "./sync-provider";

/** The film page's "Watching" switch, amber while it runs. */
export function WatchingButton({ film, entry, meta, tiles }: { film: Film; entry?: Entry; meta: Meta; tiles?: boolean }) {
  const on = isWatching(entry, useNow());
  return (
    <button
      type="button"
      aria-pressed={on}
      title={on ? "You are watching this. Press to take it back" : "Mark as watching now"}
      onClick={() => library.toggleWatching(film, meta)}
      className={tiles ? `${tile(false)} ${on ? "!bg-amber font-medium !text-black" : ""}` : `flex h-12 items-center gap-2 whitespace-nowrap rounded-full px-4 text-[15px] ring-1 backdrop-blur-md transition-colors ${on ? "bg-amber font-medium text-black ring-amber" : "text-white/80 ring-white/25 hover:bg-white/10"}`}
    >
      <PopIcon on={on}>
        <Eye size={tiles ? 20 : 18} weight={on ? "fill" : "regular"} />
      </PopIcon>
      <span>Watching</span>
    </button>
  );
}

/** While it runs: who can tell. */
export function WatchingNote({ entry, className = "" }: { entry?: Entry; className?: string }) {
  const now = useNow();
  if (!isWatching(entry, now)) return null;
  return (
    <p role="status" className={`flex min-h-11 items-center gap-2.5 rounded-full px-4 py-2 text-[13px] leading-[18px] text-amber ring-1 ring-amber/45 backdrop-blur-md ${className}`}>
      <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-amber" />
      {entry?.private ? "Watching. Only you can see this." : "Shown to friends if you share what you watch."}
    </p>
  );
}

const RATINGS: Level[] = ["love", "like", "pass"];

/**
 * "Did you finish it?", then "How was it?". It keeps hold of the film it asked about, so the second step stays after the first answer has changed the
 * library. Every answer changes the film's state, so it is asked once.
 */
function useQuestion(pending: Entry | undefined) {
  const [finished, setFinished] = useState<Entry | null>(null);
  const entry = finished ?? pending;
  return {
    entry,
    rating: !!finished,
    finish: () => {
      if (!entry) return;
      library.finish(entry.film);
      setFinished(entry);
    },
    still: () => entry && library.apply(entry.film, { status: "watching", statusAt: Date.now() }),
    later: () => entry && library.apply(entry.film, { status: "paused" }),
    rate: (level: Level | null) => {
      // choosing the rating a film already has would take it back, which is not what answering means
      if (level && entry && levelOf(library.snapshot()[entry.film.id]) !== level) library.rate(entry.film, level, { moods: entry.moods, directors: entry.directors });
      setFinished(null);
    },
  };
}

/** On Discover: the latest "watching" of yours that has run out without an answer. */
function FinishCard() {
  const now = useNow();
  const ready = useSyncStatus() === "ready";
  const pending = Object.values(useLibrary())
    .filter((e) => unanswered(e, now))
    .sort((a, b) => b.statusAt! - a.statusAt!)[0];
  const q = useQuestion(ready ? pending : undefined);
  if (!q.entry) return null;
  return (
    <section aria-label="Did you finish it?" className={`${panel} max-w-[640px] p-5`}>
      <h2 className="text-lg leading-[26px] lg:text-xl lg:leading-7">{q.rating ? "Added to your diary. How was it?" : `Did you finish ${q.entry.film.title}?`}</h2>
      <p className="mt-1 text-[13px] font-light text-white/60 lg:text-sm">{q.rating ? "This is what your picks learn from." : `You marked it as watching ${dayAndTime(q.entry.statusAt!)}.`}</p>
      <div className="mt-5 flex flex-wrap gap-2">
        {q.rating ? (
          <>
            {RATINGS.map((l) => (
              <button key={l} type="button" onClick={() => q.rate(l)} className={secondary}>{LEVELS[l]}</button>
            ))}
            <button type="button" onClick={() => q.rate(null)} className="h-11 rounded-full px-3 text-[15px] text-white/60 hover:text-white">Skip</button>
          </>
        ) : (
          <>
            <button type="button" onClick={q.finish} className={`${primary} !h-11 !px-5`}>Finished</button>
            <button type="button" onClick={q.still} className={secondary}>Still watching</button>
            <button type="button" onClick={q.later} className="h-11 rounded-full px-3 text-[15px] text-white/60 hover:text-white">Not tonight</button>
          </>
        )}
      </div>
    </section>
  );
}

const stacked = "flex h-[52px] w-full items-center justify-center rounded-full text-[15px]";

/** The same question as a sheet, on the page of a film whose "watching" has run out. Closing it leaves the question waiting on Discover. */
export function FinishSheet({ entry }: { entry?: Entry }) {
  const now = useNow();
  const ready = useSyncStatus() === "ready";
  const [closed, setClosed] = useState(false);
  const q = useQuestion(ready && !closed && unanswered(entry, now) ? entry : undefined);
  const close = () => (q.rating ? q.rate(null) : setClosed(true));
  return (
    <Sheet narrow open={!!q.entry} title={q.rating ? "How was it?" : `Did you finish ${q.entry?.film.title}?`} label="Did you finish it?" onClose={close}>
      {q.entry && (
        <div className="flex flex-col gap-2">
          <p className="mb-4 text-[15px] font-light text-white/60">{q.rating ? `Added to your diary for ${dayName(q.entry.statusAt!)}.` : `You marked it as watching ${dayAndTime(q.entry.statusAt!)}.`}</p>
          {q.rating ? (
            <>
              {RATINGS.map((l) => (
                <button key={l} type="button" onClick={() => q.rate(l)} className={`${stacked} bg-white/10`}>{LEVELS[l]}</button>
              ))}
              <button type="button" onClick={() => q.rate(null)} className={`${stacked} text-white/60`}>Skip</button>
            </>
          ) : (
            <>
              <button type="button" onClick={q.finish} className={`${stacked} bg-white font-medium text-black`}>Finished</button>
              <button type="button" onClick={q.still} className={`${stacked} bg-white/10`}>Still watching</button>
              <button type="button" onClick={q.later} className={`${stacked} text-white/60`}>Not tonight</button>
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}

const ringed = "rounded-full ring-2 ring-amber ring-offset-2 ring-offset-ground";

/** Friends watching now as a row of faces, for Discover. */
function Faces({ list }: { list: WatchingNow[] }) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className={h2}>Watching now</h2>
        <Link href="/friends" className="text-[15px] text-white/60 underline decoration-white/25 underline-offset-4 hover:text-white">All friends</Link>
      </div>
      <ul className="no-scrollbar -mx-2 flex gap-2 overflow-x-auto px-2 py-2">
        {list.map((w) => (
          <li key={w.handle} className="shrink-0">
            <Link href={`/u/${w.handle}`} className="flex w-24 flex-col items-center gap-2 text-center">
              <span className={ringed}>
                <Avatar name={displayName(w)} size={56} />
              </span>
              <span className="w-full">
                <span className="block truncate text-[13px] leading-[17px]">{displayName(w)}</span>
                <span className="block truncate text-xs font-light text-white/55">{w.film.title}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What is live on Discover: friends watching something, and your own question. Takes no room when there is neither. */
export function LiveNow() {
  const friends = useFriendsWatching();
  return (
    <div className="mx-auto flex max-w-[1600px] flex-col gap-6 px-4 pt-10 empty:hidden md:px-10 lg:px-16">
      {friends.length > 0 && <Faces list={friends} />}
      <FinishCard />
    </div>
  );
}

/** Friends watching now as wide pictures, for the Friends page. */
export function WatchingCards() {
  const list = useFriendsWatching();
  if (!list.length) return null;
  return (
    <section className="flex flex-col gap-4">
      <h2 className={h2}>Watching now</h2>
      <ul className="no-scrollbar -mx-2 flex gap-4 overflow-x-auto px-2 pb-1">
        {list.map((w) => {
          const art = w.film.backdrop ?? w.film.thumb ?? w.film.poster;
          return (
            <li key={w.handle} className="w-[264px] shrink-0">
              <Link href={`/u/${w.handle}`} className="block">
                <span className="relative block aspect-video overflow-hidden rounded-[14px] bg-surface ring-1 ring-white/10">
                  {art && <Image src={art} alt="" fill sizes="264px" className="object-cover" />}
                </span>
                <span className="mt-3 flex items-center gap-3.5 pl-1">
                  <span className={ringed}>
                    <Avatar name={displayName(w)} size={36} />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] text-amber">{displayName(w)} is watching</span>
                    <span className="block truncate text-[15px]">{w.film.title}</span>
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
