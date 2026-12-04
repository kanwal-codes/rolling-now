"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "motion/react";
import { LEVELS, levelOf, library, ratingLabel, useLibrary, type Entry, type Level } from "@/lib/library";
import { shortDate } from "@/lib/dates";
import { ListsView } from "./lists-view";
import { MOODS } from "@/lib/types";
import { useAccount } from "@/lib/account";
import { PosterCard } from "./poster-card";
import { ConfirmDialog } from "./confirm-dialog";

type Tab = "watchlist" | "lists" | "reminders" | "loved" | "watched" | "taste";
type FilmTab = Exclude<Tab, "taste" | "lists">;

const copy: Record<FilmTab, { title: string; body: string }> = {
  watchlist: { title: "Nothing on your watchlist yet.", body: "Open any film and choose Add to watchlist. It will wait for you here." },
  loved: { title: "No loved films yet.", body: "Tap the heart on a film you loved and Rolling Now will start to learn your taste." },
  reminders: { title: "No reminders yet.", body: "Tap Remind me on anything in Coming soon and it will wait for you here, then show up in New once it is out." },
  watched: { title: "Nothing marked as watched.", body: "Mark films you have seen so they stop showing up in your picks." },
};

function Empty({ tab }: { tab: FilmTab }) {
  return (
    <div className="max-w-[44ch] py-16">
      <p className="text-4xl font-extralight leading-tight tracking-tight text-white/80">{copy[tab].title}</p>
      <p className="mt-4 text-lg font-light text-white/50">{copy[tab].body}</p>
      <Link href={tab === "reminders" ? "/new" : "/"} className="mt-8 inline-block rounded-full bg-white px-7 py-3 text-[15px] font-medium text-black transition-transform active:scale-[0.98]">
        {tab === "reminders" ? "See what is coming" : "Browse films"}
      </Link>
    </div>
  );
}

function Taste({ entries }: { entries: Entry[] }) {
  const [confirm, setConfirm] = useState(false);
  const count = (f: (e: Entry) => boolean) => entries.filter(f).length;
  const stats = [
    { label: "Saved", n: count((e) => !!e.saved) },
    { label: "Watched", n: count((e) => !!e.watched) },
    { label: "Loved", n: count((e) => e.rating === "love") },
    { label: "Passed", n: count((e) => e.rating === "pass") },
  ];
  const liked = entries.filter((e) => e.rating === "love" || e.saved || (e.verdict ?? 0) >= 2);
  const moods = MOODS.map((m) => ({ ...m, n: liked.filter((e) => e.moods.includes(m.key)).length })).sort((a, b) => b.n - a.n);
  const max = Math.max(1, ...moods.map((m) => m.n));

  return (
    <div className="grid gap-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section>
        <h2 className="mb-8 text-3xl font-light tracking-tight">So far</h2>
        <dl className="grid grid-cols-2 gap-x-10 gap-y-10">
          {stats.map((s) => (
            <div key={s.label}>
              <dd className="text-7xl font-extralight tabular-nums leading-none">{s.n}</dd>
              <dt className="mt-3 text-base font-light text-white/55">{s.label}</dt>
            </div>
          ))}
        </dl>
        {entries.some((e) => e.watched && levelOf(e)) && (
          <ul className="mt-14 flex flex-col gap-3">
            {(Object.keys(LEVELS) as Level[]).map((l) => {
              const n = entries.filter((e) => e.watched && levelOf(e) === l).length;
              const most = Math.max(1, ...(Object.keys(LEVELS) as Level[]).map((k) => entries.filter((e) => e.watched && levelOf(e) === k).length));
              return (
                <li key={l} className="grid grid-cols-[130px_1fr_28px] items-center gap-4">
                  <span className="text-base text-white/85">{LEVELS[l]}</span>
                  <span className="h-1.5 rounded-full bg-white" style={{ width: `${(n / most) * 100}%`, minWidth: 6, opacity: n ? 1 : 0.15 }} />
                  <span className="text-right text-sm tabular-nums text-white/55">{n}</span>
                </li>
              );
            })}
          </ul>
        )}
        <Link href="/taste" className="mt-14 inline-block rounded-full bg-white px-7 py-3 text-[15px] font-medium text-black transition-transform active:scale-[0.98]">
          See and share your taste profile
        </Link>
      </section>
      <section>
        <h2 className="mb-8 text-3xl font-light tracking-tight">Moods you lean towards</h2>
        {liked.length === 0 ? (
          <p className="max-w-[40ch] text-lg font-light text-white/50">Love or save a few films and your moods will show up here. Nothing is guessed from a single click.</p>
        ) : (
          <ul className="flex flex-col gap-5">
            {moods.map((m) => (
              <li key={m.key} className="grid grid-cols-[110px_1fr_28px] items-center gap-4">
                <span className="text-base text-white/85">{m.label}</span>
                <span className="h-1.5 rounded-full bg-white" style={{ width: `${(m.n / max) * 100}%`, opacity: m.n ? 1 : 0.15, minWidth: 6 }} />
                <span className="text-right text-sm tabular-nums text-white/55">{m.n}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-14">
          <button type="button" onClick={() => setConfirm(true)} className="rounded-full px-6 py-2.5 text-[15px] text-white/75 ring-1 ring-white/20 transition-colors hover:bg-white/10">
            Reset my taste
          </button>
          <ConfirmDialog open={confirm} title="Reset your taste?" body="Everything you saved, watched and rated will be cleared, and your picks start from scratch." confirm="Reset" onConfirm={() => { library.reset(); setConfirm(false); }} onCancel={() => setConfirm(false)} />
        </div>
      </section>
    </div>
  );
}

const watchedOn = (e: Entry) => e.watchedAt ?? e.at;
const day = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { month: "short", day: "numeric" });

/** What was watched, newest first, by month, each film with the day it was marked and the verdict given. */
function WatchedHistory({ entries }: { entries: Entry[] }) {
  const months = new Map<string, Entry[]>();
  for (const e of [...entries].sort((a, b) => watchedOn(b) - watchedOn(a))) {
    const label = new Date(watchedOn(e)).toLocaleDateString("en-CA", { month: "long", year: "numeric" });
    months.set(label, [...(months.get(label) ?? []), e]);
  }
  return (
    <div className="flex flex-col gap-14">
      {[...months].map(([month, list]) => (
        <section key={month} aria-label={month}>
          <h2 className="mb-6 text-sm font-normal text-white/50">
            {month} <span className="tabular-nums text-white/35">· {list.length}</span>
          </h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(176px,1fr))] gap-x-5 gap-y-10">
            {list.map((e) => (
              <PosterCard key={e.film.id} film={e.film} width={176} note={[day(watchedOn(e)), ratingLabel(e)].filter(Boolean).join(" · ")} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

export function LibraryView({ start = "watchlist" }: { start?: Tab }) {
  const [tab, setTab] = useState<Tab>(start);
  const reduce = useReducedMotion();
  const lib = useLibrary();
  const entries = useMemo(() => Object.values(lib).sort((a, b) => b.at - a.at), [lib]);
  const tabs: { key: Tab; label: string; n?: number }[] = [
    { key: "watchlist", label: "Watchlist", n: entries.filter((e) => e.saved).length },
    { key: "lists", label: "Lists" },
    { key: "reminders", label: "Reminders", n: entries.filter((e) => e.remind).length },
    { key: "loved", label: "Loved", n: entries.filter((e) => e.rating === "love").length },
    { key: "watched", label: "Watched", n: entries.filter((e) => e.watched).length },
    { key: "taste", label: "Taste" },
  ];
  const shown = entries.filter((e) => (tab === "watchlist" ? e.saved : tab === "reminders" ? e.remind : tab === "loved" ? e.rating === "love" : tab === "watched" ? e.watched : false));

  const account = useAccount();
  // The library is kept in an account; without one there is nothing to keep, so offer the way in instead of empty tabs.
  if (account.enabled && account.loaded && !account.signedIn) {
    return (
      <main className="mx-auto min-h-[100dvh] max-w-[1600px] px-4 md:px-10 pb-32 pt-40 lg:px-16">
        <h1 className="text-6xl font-extralight tracking-tight">Library</h1>
        <div className="max-w-[48ch] py-16">
          <p className="text-4xl font-extralight leading-tight tracking-tight text-white/80">Sign in to keep your library.</p>
          <p className="mt-4 text-lg font-light text-white/50">Your watchlist, lists, loves and ratings are saved to your account, so they follow you to any device and make your picks fit you better.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/sign-up" className="rounded-full bg-white px-7 py-3 text-[15px] font-medium text-black transition-transform active:scale-[0.98]">
              Create an account
            </Link>
            <Link href="/sign-in" className="rounded-full px-7 py-3 text-[15px] text-white/85 ring-1 ring-white/20 hover:bg-white/10">
              Sign in
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-[100dvh] max-w-[1600px] px-4 md:px-10 pb-32 pt-40 lg:px-16">
      <h1 className="text-6xl font-extralight tracking-tight">Library</h1>

      <LayoutGroup id="library-tabs">
        <div role="tablist" aria-label="Library" className="no-scrollbar mt-10 flex gap-2 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={`relative shrink-0 rounded-full px-5 py-2.5 text-[15px] transition-colors ${tab === t.key ? "text-black" : "text-white/70 hover:text-white"}`}
            >
              {tab === t.key && (
                <motion.span layoutId="library-pill" className="absolute inset-0 rounded-full bg-white" transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 380, damping: 34 }} />
              )}
              <span className="relative">
                {t.label}
                {t.n ? <span className="ml-2 tabular-nums opacity-60">{t.n}</span> : null}
              </span>
            </button>
          ))}
        </div>
      </LayoutGroup>

      <AnimatePresence mode="wait">
        <motion.div key={tab} initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }} className="mt-12">
          {tab === "taste" ? (
            <Taste entries={entries} />
          ) : tab === "lists" ? (
            <ListsView />
          ) : shown.length === 0 ? (
            <Empty tab={tab} />
          ) : (
            tab === "watched" ? (
              <WatchedHistory entries={shown} />
            ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(176px,1fr))] gap-x-5 gap-y-10">
              {shown.map((e) => (
                <PosterCard key={e.film.id} film={e.film} width={176} note={tab === "reminders" && e.film.date ? shortDate(e.film.date) : undefined} />
              ))}
            </div>
            )
          )}
        </motion.div>
      </AnimatePresence>
    </main>
  );
}
