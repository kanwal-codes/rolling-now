"use client";

import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useEffectEvent, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowUp, ArrowsClockwise, Clock, Sparkle, X } from "@phosphor-icons/react";
import { askCriteria, askMessage } from "@/app/actions";
import { crisisReply, inDistress } from "@/lib/distress";
import { emptyCriteria, uiMoods, type AskError, type AskResponse, type AskResult, type Criteria } from "@/lib/ask-types";
import { askPerson, streamAsk, type AgentCard } from "@/lib/ask-stream";
import { useAccount } from "@/lib/account";
import { library, useLibrary } from "@/lib/library";
import { settings as settingsStore, useSettings } from "@/lib/settings";
import { toast } from "@/lib/toast";
import { flyFrom, preloadFilm } from "@/lib/fly";
import { useFilmOpener } from "./film-provider";
import { SaveMenu } from "./save-menu";
import { YourTake } from "./your-take";

const ease = [0.16, 1, 0.3, 1] as const;
const starters = ["Something cozy and short", "A romance, nothing sad", "Funny, under 90 minutes", "Surprise me"];
// The "Searching for" chips (click one to drop that filter). Hidden for now; the code stays so it can come back.
const SHOW_FILTERS = false;
const tidy = (r: string) => r.replace(/^(genre|mood): /, "").replace(/^./, (c) => c.toUpperCase());

type Turn = { from: "me" | "app"; text: string; films?: string[] };

const toResult = (c: AgentCard): AskResult => ({ film: c.film, explanation: c.why, reasons: c.reasons, moods: c.moods, streamingOn: c.streamingOn, mine: c.onYourServices });

function Chip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <button
      type="button"
      onClick={onRemove}
      aria-label={`Remove ${label}`}
      className="flex items-center gap-2 rounded-full py-1.5 pl-3.5 pr-2.5 text-sm text-white/90 ring-1 ring-white/20 transition-colors hover:bg-white/10"
    >
      {label}
      <X size={14} />
    </button>
  );
}

function Row({ r, onHide, index }: { r: AskResult; onHide: () => void; index: number }) {
  const { open } = useFilmOpener();
  const poster = useRef<HTMLButtonElement>(null);
  const entry = useLibrary()[r.film.id];
  const reduce = useReducedMotion();
  const icon = "grid size-10 place-items-center rounded-full ring-1 ring-white/15 transition-colors hover:bg-white/10";
  const meta = [r.film.year || null, r.film.runtime ? `${r.film.runtime} min` : null].filter(Boolean).join(" · ");
  const where = (r.streamingOn ?? []).filter((n, i, a) => a.indexOf(n) === i && !/Amazon Channel|with Ads/i.test(n)).slice(0, 3);
  return (
    <motion.li
      initial={reduce ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0, marginBottom: 0 }}
      transition={{ duration: 0.5, ease, delay: index * 0.06 }}
      className="flex gap-5 border-b border-white/10 py-7 first:pt-0 sm:gap-6"
    >
      <button ref={poster} type="button" onClick={() => open(r.film, flyFrom(poster.current))} onPointerEnter={() => preloadFilm(r.film)} aria-label={`Open ${r.film.title}`} className="group shrink-0 self-start">
        <div data-fly className="relative aspect-[2/3] w-[92px] overflow-hidden rounded-[10px] bg-surface ring-1 ring-white/10 group-hover:ring-2 group-hover:ring-white sm:w-[124px]">
          {r.film.poster && <Image src={r.film.poster} alt="" fill sizes="124px" className="object-cover object-top" />}
        </div>
      </button>
      <div className="min-w-0 flex-1">
        <button type="button" onClick={() => open(r.film, flyFrom(poster.current))} onPointerEnter={() => preloadFilm(r.film)} className="text-left">
          <h3 className="text-balance text-2xl font-light leading-[1.15] tracking-tight hover:underline hover:decoration-white/30 hover:underline-offset-4 sm:text-[28px]">{r.film.title}</h3>
        </button>
        <p className="mt-1.5 text-sm font-light tabular-nums text-white/55">
          {meta}
          {where.length > 0 && <span className={r.mine ? "text-white" : ""}> · {r.mine ? "On your services: " : "On "}{where.join(", ")}</span>}
        </p>
        {r.explanation && <p className="mt-3 max-w-[54ch] text-[15px] font-light leading-relaxed text-white/80">{r.explanation}</p>}
        {r.reasons.length > 0 && r.explanation && (
          <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Why it fits">
            {Array.from(new Set(r.reasons.map(tidy))).slice(0, 3).map((x) => (
              <li key={x} className="rounded-full px-3 py-1 text-xs font-light text-white/60 ring-1 ring-white/10">
                {x}
              </li>
            ))}
          </ul>
        )}
        <div className="mt-5 flex items-center gap-2">
          <SaveMenu film={r.film} meta={{ moods: uiMoods(r.moods) }} size={40} place="below" />
          <YourTake film={r.film} entry={entry} meta={{ moods: uiMoods(r.moods) }} compact place="below" onRate={(l) => l === "pass" && onHide()} />
          <button type="button" aria-label="Not right now" title="Not right now: hide for this session only" onClick={onHide} className={`${icon} ml-2`}>
            <Clock size={18} />
          </button>
        </div>
      </div>
    </motion.li>
  );
}

/** A question typed on Discover arrives as /ask?q=. It is taken off the address first, so a reload or Back does not ask it again. */
function FromHome({ send }: { send: (q: string) => void }) {
  const q = useSearchParams().get("q");
  const ask = useEffectEvent(send);
  useEffect(() => {
    if (!q) return;
    // a tick later, so the practice unmount in development cannot send it twice
    const t = setTimeout(() => {
      window.history.replaceState(null, "", "/ask");
      ask(q);
    }, 0);
    return () => clearTimeout(t);
  }, [q]);
  return null;
}

export function AskView() {
  const account = useAccount();
  const guest = account.enabled && account.loaded && !account.signedIn;
  const [turns, setTurns] = useState<Turn[]>([]);
  const [criteria, setCriteria] = useState<Criteria>(emptyCriteria);
  const [results, setResults] = useState<AskResult[]>([]);
  const [hidden, setHidden] = useState<string[]>([]);
  const [batch, setBatch] = useState(0); // counts the sets of picks shown, so a new set replaces the old one as a whole instead of rows trading places
  const [awaiting, setAwaiting] = useState(false); // a question is out and its picks have not arrived yet, so the old ones stay dimmed
  const picks = useRef<HTMLElement>(null);
  const [seen, setSeen] = useState<string[]>([]); // every film already shown in this chat, so nothing is offered twice
  const [chips, setChips] = useState<string[]>([]); // what the guide suggests saying next
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const abort = useRef<AbortController | null>(null);
  const reduce = useReducedMotion();
  const lib = useLibrary();
  const settings = useSettings();
  const liked = Object.values(lib).filter((e) => e.rating === "love" || e.saved || (e.verdict ?? 0) >= 2).length;
  const personal = liked >= 2;
  const started = turns.length > 0;

  useEffect(() => () => abort.current?.abort(), []);

  const last = turns[turns.length - 1];
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [turns.length, last?.text.length, chips.length, busy]); // busy: the suggested replies only appear once it clears

  /** Sets the text of the newest app message, adding one if the last message is the person's. */
  const say = (fn: (t: string) => string) =>
    setTurns((t) => (t.length && t[t.length - 1].from === "app" ? [...t.slice(0, -1), { ...t[t.length - 1], text: fn(t[t.length - 1].text) }] : [...t, { from: "app", text: fn("") }]));

  /** Remembers which cards came with the newest reply, so "the second one" can be asked about next. */
  const shownWith = (films: string[]) => setTurns((t) => (t.length && t[t.length - 1].from === "app" ? [...t.slice(0, -1), { ...t[t.length - 1], films }] : [...t, { from: "app", text: "", films }]));

  // The one-shot answer, used when the conversational guide is not available (no api, no key) and by removing a filter chip.
  const apply = (res: AskResponse | AskError) => {
    if ("error" in res) return say(() => res.error);
    setCriteria(res.criteria);
    setResults(res.clarification ? res.results.map((r) => ({ ...r, explanation: "", reasons: [] })) : res.results);
    setBatch((b) => b + 1);
    setAwaiting(false);
    setSeen((s) => [...s, ...res.results.map((r) => r.film.id)]);
    shownWith(res.results.map((r) => r.film.id));
    setHidden([]);
    setChips(res.clarification ? ["Make me laugh", "Something tense", "A date night film", "Under 90 minutes", "Surprise me"] : []);
    say(() => [res.reply, ...res.notes].join("\n\n"));
  };

  const send = async (message: string) => {
    const m = message.trim();
    if (!m || busy) return;
    const history = [...turns, { from: "me" as const, text: m }];
    setTurns([...history, { from: "app", text: "" }]);
    setText("");
    setChips([]);
    setBusy(true);
    setAwaiting(true);
    const failed = (e: string) => (inDistress(m) ? crisisReply(m) : e); // an error never stands in for the crisis lines
    const ctl = new AbortController();
    abort.current = ctl;
    const body = {
      messages: history.slice(-12).map((t) => ({ role: t.from === "me" ? "user" : "assistant", text: t.text, films: t.films?.map(Number) })),
      person: askPerson(lib, settings),
      excludeIds: [...seen, ...hidden].map(Number).filter(Number.isFinite),
    };
    const status = await streamAsk(
      body,
      {
        onText: (d) => say((t) => t + d),
        onCards: (cards) => {
          setResults(cards.map(toResult));
          setBatch((b) => b + 1);
          setAwaiting(false);
          setSeen((s) => [...s, ...cards.map((c) => c.film.id)]);
          shownWith(cards.map((c) => c.film.id));
          setHidden([]);
        },
        onCriteria: setCriteria,
        onSuggestions: setChips,
        onRetract: () => say(() => ""),
        onFeedback: (f) => {
          // already saved in the account by the guide; this brings the screen up to date, and the library's own sync sends the same state again harmlessly
          f.liked.forEach((film) => library.apply(film, { rating: "love" }));
          f.disliked.forEach((film) => library.apply(film, { rating: "pass" }));
          f.seen.forEach((film) => library.apply(film, { watched: true }, { undated: true }));
          if (f.prefs) settingsStore.setPrefs(f.prefs);
          toast({ key: "chat-feedback", text: f.text });
        },
        onError: (e) => say((t) => (t ? `${t}\n\n${failed(e)}` : failed(e))),
      },
      ctl.signal,
    );
    if (status === "unavailable") apply(await askMessage(m, started ? criteria : null, hidden));
    else if (status !== "ok") say(() => failed(status.message));
    setBusy(false);
    setAwaiting(false);
  };

  const rerun = async (next: Criteria) => {
    setBusy(true);
    apply(await askCriteria(next, hidden));
    setBusy(false);
  };

  const hours = (m: number) => (m >= 120 && m % 60 === 0 ? `${m / 60} hours` : `${m} min`);
  const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
  const filters: { label: string; remove: () => void }[] = [
    ...criteria.languages.map((l) => ({ label: l === "hi" ? "Hindi" : "English", remove: () => rerun({ ...criteria, languages: criteria.languages.filter((x) => x !== l) }) })),
    ...criteria.genresInclude.map((g) => ({ label: g, remove: () => rerun({ ...criteria, genresInclude: criteria.genresInclude.filter((x) => x !== g) }) })),
    ...criteria.genresExclude.map((g) => ({ label: `Not ${g.toLowerCase()}`, remove: () => rerun({ ...criteria, genresExclude: criteria.genresExclude.filter((x) => x !== g) }) })),
    ...criteria.moods.map((m) => ({ label: cap(m), remove: () => rerun({ ...criteria, moods: criteria.moods.filter((x) => x !== m) }) })),
    ...criteria.people.map((p) => ({ label: p, remove: () => rerun({ ...criteria, people: criteria.people.filter((x) => x !== p) }) })),
    ...(criteria.similarToTitle ? [{ label: `Like ${criteria.similarToTitle}`, remove: () => rerun({ ...criteria, similarToTitle: null, intentType: "search" }) }] : []),
    ...(criteria.runtimeMax ? [{ label: `Under ${hours(criteria.runtimeMax)}`, remove: () => rerun({ ...criteria, runtimeMax: null }) }] : []),
    ...(criteria.runtimeMin ? [{ label: `Over ${hours(criteria.runtimeMin)}`, remove: () => rerun({ ...criteria, runtimeMin: null }) }] : []),
    ...(criteria.yearMin ? [{ label: `Since ${criteria.yearMin}`, remove: () => rerun({ ...criteria, yearMin: null }) }] : []),
    ...(criteria.yearMax ? [{ label: `Up to ${criteria.yearMax}`, remove: () => rerun({ ...criteria, yearMax: null }) }] : []),
    ...(criteria.certificationMax ? [{ label: `Rated ${criteria.certificationMax} or lower`, remove: () => rerun({ ...criteria, certificationMax: null }) }] : []),
    ...(criteria.avoidText ? [{ label: `Avoiding: ${criteria.avoidText}`, remove: () => rerun({ ...criteria, avoidText: null, emotionalIntensityMax: null, suspenseMax: null }) }] : []),
  ];

  const visible = results.filter((r) => !hidden.includes(r.film.id));
  const thinking = busy && !!last && last.from === "app" && last.text === "";

  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-[1600px] flex-col gap-10 px-4 pb-24 pt-24 md:px-6 md:pb-10 md:pt-28 lg:grid lg:h-[100dvh] lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)] lg:gap-0 lg:px-16 lg:pb-0 lg:pt-32">
      <Suspense fallback={null}>
        <FromHome send={(q) => void send(q)} />
      </Suspense>
      <section className="flex min-h-0 flex-col lg:pb-8 lg:pr-12">
        <div ref={scroller} className="no-scrollbar min-h-0 flex-1 pb-6 lg:-mx-1 lg:-mt-1 lg:overflow-y-auto lg:px-1 lg:pt-1">
          {!started ? (
            <div>
              <h1 className="text-balance text-5xl font-extralight leading-[1.08] tracking-tight">What are you in the mood for?</h1>
              <p className="mt-5 max-w-[34ch] text-lg font-light text-white/60">Describe the night in your own words. Mood, length, language, anything.</p>
              {personal ? (
                <p className="mt-4 flex items-center gap-2 text-sm font-light text-white/55">
                  <Sparkle size={16} /> Picks are tuned to the films you have loved and saved.
                </p>
              ) : (
                <p className="mt-4 max-w-[40ch] text-sm font-light text-white/45">{guest ? "With an account, the picks also learn from the films you love and save." : "Love or save a couple of films and I will start picking for you."}</p>
              )}
              <ul className="mt-8 flex flex-col gap-2">
                {[personal ? "Pick something for me tonight" : starters[0], ...starters.slice(1)].map((s) => (
                  <li key={s}>
                    <button type="button" onClick={() => send(s)} className="w-full rounded-2xl px-5 py-4 text-left text-base font-light text-white/80 ring-1 ring-white/10 transition-colors hover:bg-white/[0.06] hover:text-white">
                      {s}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="flex flex-col gap-6">
              {turns.map((t, i) =>
                t.from === "me" ? (
                  <motion.p key={i} initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease }} className="ml-auto max-w-[85%] rounded-3xl rounded-br-lg bg-white/10 px-5 py-3.5 text-base text-white">
                    {t.text}
                  </motion.p>
                ) : t.text ? (
                  <motion.div key={i} initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease }} className="flex max-w-[92%] flex-col gap-3 text-base font-light leading-relaxed text-white/85">
                    {t.text.split("\n\n").filter(Boolean).map((p, j, all) => (
                      <p key={j}>
                        {p}
                        {busy && i === turns.length - 1 && j === all.length - 1 && <span aria-hidden="true" className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-pulse bg-white/70" />}
                      </p>
                    ))}
                  </motion.div>
                ) : null,
              )}
              {thinking && (
                <p role="status" aria-label="Thinking" className="flex gap-1.5 py-1">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="size-2 animate-pulse rounded-full bg-white/50" style={{ animationDelay: `${i * 160}ms` }} />
                  ))}
                </p>
              )}
              {chips.length > 0 && !busy && (
                <div className="flex flex-wrap gap-2">
                  {chips.map((q) => (
                    <button key={q} type="button" onClick={() => send(q)} className="rounded-full px-4 py-2 text-sm text-white/80 ring-1 ring-white/20 hover:bg-white/10">
                      {q}
                    </button>
                  ))}
                </div>
              )}
              {SHOW_FILTERS && filters.length > 0 && !busy && (
                <div aria-label="What I searched for">
                  <p className="mb-2.5 text-xs font-normal uppercase tracking-wider text-white/40">Searching for</p>
                  <div className="flex flex-wrap gap-2">
                    {filters.map((c) => (
                      <Chip key={c.label} label={c.label} onRemove={c.remove} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send(text);
          }}
          className="sticky bottom-[calc(5rem+env(safe-area-inset-bottom))] md:bottom-4 z-10 flex items-center gap-2 rounded-full bg-[#1b1b21] p-2 pl-6 ring-1 ring-white/15 transition-shadow focus-within:ring-2 focus-within:ring-white/70 lg:static lg:bg-white/[0.08]"
        >
          <label htmlFor="ask-input" className="sr-only">
            Describe what you want to watch
          </label>
          <input
            id="ask-input"
            ref={input}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={started ? "Refine or ask about a film" : "Describe the night"}
            className="min-w-0 flex-1 bg-transparent text-base text-white outline-none placeholder:text-white/45"
            autoComplete="off"
            maxLength={400}
          />
          <button type="submit" aria-label="Send" disabled={!text.trim() || busy} className="grid size-11 place-items-center rounded-full bg-white text-black transition-opacity disabled:bg-white/15 disabled:text-white/50">
            <ArrowUp size={20} weight="bold" />
          </button>
        </form>
      </section>

      <section ref={picks} className="no-scrollbar min-h-0 pb-24 lg:-mr-1 lg:-mt-1 lg:overflow-y-auto lg:border-l lg:border-white/[0.08] lg:pb-10 lg:pl-12 lg:pr-1 lg:pt-1 lg:[mask-image:linear-gradient(to_bottom,black_calc(100%-56px),transparent)]">
        {visible.length > 0 ? (
          <AnimatePresence mode="wait" initial={false} onExitComplete={() => picks.current?.scrollTo({ top: 0 })}>
          <motion.div
            key={batch}
            animate={{ opacity: awaiting ? 0.4 : 1 }} // dimmed while the next answer is on its way
            exit={{ opacity: 0, transition: { duration: reduce ? 0 : 0.18 } }}
            transition={{ duration: 0.3 }}
            aria-busy={busy}
          >
            <div className="mb-5 flex h-9 items-center justify-between gap-4">
              <p className="flex items-center gap-2 text-sm font-normal text-white/55">
                {personal && <Sparkle size={16} />}
                {personal ? "Picked for you" : "Picks"} <span className="tabular-nums text-white/35">· {visible.length}</span>
              </p>
              <button type="button" onClick={() => send("Show me different ones")} disabled={busy} className="flex items-center gap-2 rounded-full py-2 pl-4 pr-5 text-sm text-white/80 ring-1 ring-white/20 hover:bg-white/10 disabled:opacity-50">
                <ArrowsClockwise size={16} />
                Different ones
              </button>
            </div>
            <ul>
              <AnimatePresence initial={false}>
                {visible.map((r, i) => (
                  <Row key={r.film.id} r={r} index={i} onHide={() => setHidden((h) => [...h, r.film.id])} />
                ))}
              </AnimatePresence>
            </ul>
          </motion.div>
          </AnimatePresence>
        ) : busy ? (
          <ul aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <li key={i} className="flex gap-6 border-b border-white/10 py-7 first:pt-0">
                <div className="skeleton aspect-[2/3] w-[124px] shrink-0 rounded-[10px]" />
                <div className="flex-1 pt-1">
                  <div className="skeleton h-8 w-2/3 rounded-md" />
                  <div className="skeleton mt-3 h-4 w-16 rounded-md" />
                  <div className="skeleton mt-6 h-4 w-full max-w-[44ch] rounded-md" />
                  <div className="skeleton mt-2 h-4 w-3/4 max-w-[34ch] rounded-md" />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex h-full items-center">
            <p className="max-w-[18ch] text-balance text-5xl font-extralight leading-[1.1] tracking-tight text-white/25">
              Your picks will show up here.
            </p>
          </div>
        )}
      </section>
    </main>
  );
}
