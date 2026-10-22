"use client";

import Image from "next/image";
import Link from "next/link";
import { useSyncExternalStore, type ReactNode } from "react";
import { AnimatePresence, motion, useMotionValueEvent, useReducedMotion, useScroll, useTransform } from "motion/react";
import { ArrowLeft, Check, Heart, ListPlus, Plus, X } from "@phosphor-icons/react";
import { MOODS, REGIONS, type Film, type FilmDetail, type Provider } from "@/lib/types";
import { VERDICTS, library, useLibrary } from "@/lib/library";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSettings } from "@/lib/settings";
import { PosterCard } from "./poster-card";
import { useFilmOpener } from "./film-provider";
import { ListPanel, VerdictPanel } from "./film-panels";
import { ProviderLogo } from "./provider-tile";

const ease = [0.16, 1, 0.3, 1] as const;

const round =
  "grid size-12 place-items-center rounded-full bg-white/10 text-white ring-1 ring-white/15 backdrop-blur-md transition-colors hover:bg-white/20";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-6 text-3xl font-light tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

/** The full list of ways to watch. With {@code kinds} it shows only those groups, for when the pinned screen already covers streaming. */
function WhereToWatch({ detail, kinds }: { detail: FilmDetail; kinds?: string[] }) {
  const { region, services } = useSettings();
  const a = detail.availability[region];
  const groups: { label: string; list: Provider[] }[] = a
    ? [
        { label: "Stream", list: a.flatrate },
        { label: "Free", list: [...a.free, ...a.ads.filter((p) => !a.free.some((f) => f.id === p.id))] },
        { label: "Rent", list: a.rent },
        { label: "Buy", list: a.buy },
      ].filter((g) => g.list.length && (!kinds || kinds.includes(g.label)))
    : [];
  const mine = a ? [...a.flatrate, ...a.free, ...a.ads].filter((p) => services.includes(p.id)) : [];
  const regionName = REGIONS.find((r) => r.code === region)?.name ?? region;
  if (kinds && groups.length === 0) return null;

  return (
    <Section title={kinds ? "Rent or buy" : "Where to watch"}>
      {groups.length === 0 ? (
        <p className="max-w-[48ch] text-lg font-light text-white/60">Not available to stream, rent or buy in {regionName} right now.</p>
      ) : (
        <>
          {services.length > 0 && !kinds && (
            <p className="mb-8 text-xl font-light text-white/90">
              {mine.length ? `On ${[...new Set(mine.map((p) => p.name))].join(" and ")}, in your services.` : "Not on any of your services."}
            </p>
          )}
          <div className="flex flex-col gap-7">
            {groups.map((g) => (
              <div key={g.label} className="grid grid-cols-[72px_1fr] items-start gap-4">
                <h3 className="pt-3 text-sm font-light text-white/50">{g.label}</h3>
                <ul className="flex flex-wrap gap-3">
                  {g.list.map((p) => (
                    <li
                      key={p.id}
                      className={`flex items-center gap-3 rounded-2xl py-2 pl-2 pr-5 ring-1 ${services.includes(p.id) ? "bg-white/[0.12] ring-white/50" : "bg-white/[0.04] ring-white/10"}`}
                    >
                      <ProviderLogo p={p} size={40} />
                      <span className="text-[15px] text-white/90">{p.name}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </>
      )}
      <p className="mt-8 text-sm font-light text-white/45">
        {regionName}.{" "}
        <Link href="/services" className="underline decoration-white/25 underline-offset-4 hover:text-white">
          Change country or services
        </Link>
        . Availability from JustWatch.
      </p>
    </Section>
  );
}

function PersonLink({ id, name, go }: { id: string; name: string; go: (href: string) => void }) {
  return (
    <a href={`/person/${id}`} onClick={(e) => { e.preventDefault(); go(`/person/${id}`); }} className="underline decoration-white/25 underline-offset-4 transition-colors hover:decoration-white">
      {name}
    </a>
  );
}

// "2009-12-23" becomes "December 23, 2009"; a bare year (sample data) is left alone.
function releaseLabel(date: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T12:00:00`).toLocaleDateString("en-CA", { year: "numeric", month: "long", day: "numeric" }) : date;
}

const LEVELS = {
  energy: ["", "Calm", "Moderate", "High energy"],
  intensity: ["", "Light", "Mild", "Weighty", "Heavy", "Devastating"],
  romance: ["No romance", "Subtle romance", "Romantic subplot", "Romance at the centre"],
  suspense: ["No suspense", "Some suspense", "Suspenseful", "Edge of your seat"],
} as const;

const label = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function Feel({ detail }: { detail: FilmDetail }) {
  const v = detail.vibe;
  if (!v && detail.moods.length === 0) return null;
  const facts = v
    ? [
        v.energy ? LEVELS.energy[v.energy] : null,
        v.emotionalIntensity ? LEVELS.intensity[v.emotionalIntensity] : null,
        v.pacing ? `${label(v.pacing)} pace` : null,
        v.romanceLevel ? LEVELS.romance[v.romanceLevel] : null,
        v.suspense ? LEVELS.suspense[v.suspense] : null,
      ].filter(Boolean)
    : [];
  const unsure = !!v && v.confidence < 0.45;
  return (
    <Section title="How it feels">
      {v?.summary && <p className="mb-7 max-w-[56ch] text-xl font-light leading-relaxed text-white/85">{v.summary}</p>}
      <div className="flex flex-wrap gap-2">
        {(v && v.moods.length > 0 ? v.moods.map(label) : detail.moods.map((m) => MOODS.find((x) => x.key === m)?.label)).map((m) => (
          <span key={m} className="rounded-full px-5 py-2.5 text-[15px] text-white/90 ring-1 ring-white/20">
            {m}
          </span>
        ))}
      </div>
      {facts.length > 0 && <p className="mt-6 text-[15px] font-light text-white/60">{facts.join(" · ")}</p>}
      <p className="mt-4 text-sm font-light text-white/45">
        {v ? (unsure ? "There is little to go on for this film, so these tags are a rough guess." : "Tags are written by AI from the film's description and can be wrong.") : "Mood tags are a best guess for now."}
      </p>
    </Section>
  );
}

// Two screens only: the essentials straight away, then the rest after one more scroll.
const SCENES = ["Essentials", "More"] as const;

const subscribeWide = (cb: () => void) => {
  const mq = window.matchMedia("(min-width: 1024px)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};
const useWide = () => useSyncExternalStore(subscribeWide, () => window.matchMedia("(min-width: 1024px)").matches, () => false);

function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement ?? null; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if (o === "auto" || o === "scroll") return p;
  }
  return null;
}

/** Where it can be watched right now, in a line: your services first, otherwise the first few. */
function WatchLine({ detail }: { detail: FilmDetail }) {
  const { region, services } = useSettings();
  const a = detail.availability[region];
  const country = REGIONS.find((r) => r.code === region)?.name ?? region;
  const streaming = a ? [...a.flatrate, ...a.free, ...a.ads.filter((p) => !a.free.some((f) => f.id === p.id) && !a.flatrate.some((f) => f.id === p.id))] : [];
  const mine = streaming.filter((p) => services.includes(p.id));
  const shown = (mine.length ? mine : streaming).slice(0, 4);
  return (
    <div className="mt-8">
      <p className="text-sm font-light text-white/50">{mine.length ? "On your services" : streaming.length ? `Streaming in ${country}` : `In ${country}`}</p>
      {shown.length > 0 ? (
        <ul className="mt-3 flex flex-wrap gap-2">
          {shown.map((p) => (
            <li key={p.id} title={p.name} className="flex items-center gap-2 rounded-xl bg-black/25 py-1 pl-1 pr-3 ring-1 ring-white/20 backdrop-blur-md">
              <ProviderLogo p={p} size={28} />
              <span className="text-sm">{p.name}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[15px] text-white/80">{a && (a.rent.length || a.buy.length) ? "Rent or buy only" : "Not available to stream, rent or buy"}</p>
      )}
    </div>
  );
}

/** The second screen: how it feels on the left, who is in it on the right. Everything here also appears further down the page. */
function MoreScene({ film, detail }: { film: Film; detail: FilmDetail }) {
  const { go } = useFilmOpener();
  const v = detail.vibe;
  const moods = v && v.moods.length > 0 ? v.moods.map(label) : detail.moods.map((m) => MOODS.find((x) => x.key === m)?.label ?? m);
  const facts = v
    ? [
        v.energy ? LEVELS.energy[v.energy] : null,
        v.emotionalIntensity ? LEVELS.intensity[v.emotionalIntensity] : null,
        v.pacing ? `${label(v.pacing)} pace` : null,
        v.romanceLevel ? LEVELS.romance[v.romanceLevel] : null,
        v.suspense ? LEVELS.suspense[v.suspense] : null,
      ].filter(Boolean)
    : [];
  const kicker = "mb-5 text-sm font-normal text-white/60";
  return (
    <div className="flex w-full items-center justify-between gap-16">
      <div className="max-w-[560px]">
        {film.overview && (
          <div className="mb-12">
            <p className={kicker}>The story</p>
            <p className={`font-light text-white/90 ${film.overview.length > 420 ? "text-lg leading-[1.65]" : "text-xl leading-[1.6]"}`}>{film.overview}</p>
          </div>
        )}
        <p className={kicker}>How it feels</p>
        {v?.summary && <p className="text-2xl font-extralight leading-[1.3] tracking-tight">{v.summary}</p>}
        {moods.length > 0 && (
          <div className="mt-6 flex flex-wrap gap-2">
            {moods.map((m) => (
              <span key={m} className="rounded-full bg-black/20 px-4 py-2 text-sm text-white/90 ring-1 ring-white/25 backdrop-blur-md">
                {m}
              </span>
            ))}
          </div>
        )}
        {facts.length > 0 && <p className="mt-5 text-sm font-light text-white/65">{facts.join(" · ")}</p>}
        <p className="mt-4 text-xs font-light text-white/45">{v ? "Tags are written by AI from the film's description and can be wrong." : "Mood tags are a best guess for now."}</p>
      </div>
      {detail.cast.length > 0 && (
        <div className="w-[380px] shrink-0">
          <p className={kicker}>Starring</p>
          <ul className="flex flex-col gap-5">
            {detail.cast.slice(0, 5).map((c) => (
              <li key={c.id + c.role}>
                <a href={`/person/${c.id}`} onClick={(e) => { e.preventDefault(); go(`/person/${c.id}`); }} className="group flex items-center gap-4">
                  <span className="relative size-14 shrink-0 overflow-hidden rounded-full bg-white/10 ring-1 ring-white/20">
                    {c.photo && <Image src={c.photo} alt="" fill sizes="56px" className="object-cover" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-lg group-hover:underline group-hover:decoration-white/30 group-hover:underline-offset-4">{c.name}</span>
                    <span className="block truncate text-sm font-light text-white/60">{c.role}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Skeleton({ className }: { className: string }) {
  return <div className={`animate-pulse rounded-md bg-white/[0.06] ${className}`} />;
}

export function FilmView({
  film,
  detail,
  layoutId,
  onBack,
  isSample,
}: {
  film: Film;
  detail: FilmDetail | null;
  layoutId?: string;
  onBack: () => void;
  isSample?: boolean;
}) {
  const reduce = useReducedMotion();
  const entry = useLibrary()[film.id];
  const saved = !!entry?.saved;
  const watched = !!entry?.watched;
  const rating = entry?.rating ?? null;
  const moods = detail?.moods ?? [];
  const taste = { moods, directors: detail?.directors.map((d) => d.name) };
  const { go } = useFilmOpener();
  const [open, setOpen] = useState<"verdict" | "list" | null>(null);
  const actions = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => !actions.current?.contains(e.target as Node) && setOpen(null);
    const key = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), setOpen(null));
    document.addEventListener("pointerdown", down);
    window.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", down);
      window.removeEventListener("keydown", key, true);
    };
  }, [open]);

  // The scroll stage: on wide screens the hero stays pinned while scrolling swaps the scene on top of the picture.
  const stage = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLElement | null>(null);
  const wide = useWide();
  const [scene, setScene] = useState(0);
  useLayoutEffect(() => {
    scroller.current = scrollParent(stage.current) ?? document.documentElement; // the page itself scrolls on a direct visit
  }, []);
  const { scrollYProgress } = useScroll({ target: stage, container: scroller, offset: ["start start", "end end"] });
  useMotionValueEvent(scrollYProgress, "change", (p) => setScene(wide && detail && p >= 0.22 ? 1 : 0));
  const zoom = useTransform(scrollYProgress, [0, 1], [1, reduce ? 1 : 1.12]);
  const jump = (i: number) => {
    const el = stage.current;
    const root = scroller.current;
    if (!el || !root) return;
    const page = root === document.documentElement;
    const top = el.getBoundingClientRect().top - (page ? 0 : root.getBoundingClientRect().top) + (page ? window.scrollY : root.scrollTop);
    const length = el.offsetHeight - window.innerHeight;
    (page ? window : root).scrollTo({ top: top + (i === 0 ? 0 : 0.4 * length), behavior: reduce ? "auto" : "smooth" });
  };
  const staged = wide && !!detail;

  const runtime = detail?.runtime ?? film.runtime;
  const meta = [film.year || null, runtime ? `${runtime} min` : null, detail?.certification, detail?.genres.slice(0, 3).join(", ")]
    .filter(Boolean)
    .join(" · ");
  const heroSrc = film.backdrop ?? film.thumb;
  const reveal = (delay: number) => ({
    initial: reduce ? false : { opacity: 0, y: 22 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.8, ease, delay },
  });

  return (
    <div className="relative">
      {/* Ambient layer: the backdrop blurred, so the page below the header takes the film's colour. */}
      {heroSrc && (
        <motion.div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 1.2, delay: 0.3 }}
        >
          <Image src={heroSrc} alt="" fill sizes="25vw" className="scale-125 object-cover opacity-50 blur-[90px] saturate-150" />
          <div className="absolute inset-0 bg-ground/45" />
        </motion.div>
      )}

      <button
        type="button"
        onClick={onBack}
        className="fixed left-10 top-6 z-30 flex items-center gap-2 rounded-full bg-black/40 py-3 pl-4 pr-5 text-[15px] text-white ring-1 ring-white/10 backdrop-blur-xl transition-colors hover:bg-black/60"
      >
        <ArrowLeft size={18} />
        Back
      </button>

      <div ref={stage} className="relative z-10 lg:h-[170dvh]">
      <section className="relative z-10 h-[100dvh] min-h-[680px] overflow-hidden lg:sticky lg:top-0">
        <motion.div
          layoutId={layoutId}
          style={{ borderRadius: 0 }}
          transition={{ layout: { duration: 0.8, ease: [0.32, 0.72, 0, 1] } }}
          className="absolute inset-0 overflow-hidden bg-surface"
        >
          <motion.div
            className="absolute inset-0"
            initial={{ scale: 1 }}
            animate={{ scale: reduce ? 1 : 1.06 }}
            transition={{ duration: 16, ease: "linear" }}
          >
            <motion.div className="absolute inset-0" style={{ scale: zoom }}>
              {heroSrc && <Image src={heroSrc} alt="" fill priority sizes="100vw" className="object-cover object-top" />}
            </motion.div>
          </motion.div>
        </motion.div>

        <div className="absolute inset-0 bg-gradient-to-r from-ground/85 via-ground/25 to-transparent" />
        {/* While scenes play, the picture stays sharp in the middle and the sides blur and darken so text is readable on any film. */}
        <motion.div aria-hidden="true" initial={false} animate={{ opacity: staged && scene > 0 ? 1 : 0 }} transition={{ duration: reduce ? 0 : 0.6 }} className="pointer-events-none absolute inset-0">
          <div className="absolute inset-y-0 left-0 w-[56%] bg-ground/40 backdrop-blur-2xl [mask-image:linear-gradient(to_right,black_45%,transparent)]" />
          <div className="absolute inset-y-0 right-0 w-[36%] bg-ground/40 backdrop-blur-2xl [mask-image:linear-gradient(to_left,black_35%,transparent)]" />
        </motion.div>
        {/* Progressive blur: the sharp image dissolves into its own blur at the bottom. */}
        <div className="absolute inset-x-0 bottom-0 h-[55%] backdrop-blur-2xl [mask-image:linear-gradient(to_bottom,transparent,black_75%)]" />
        <div className="absolute inset-x-0 bottom-0 h-[45%] bg-gradient-to-t from-ground/90 via-ground/40 to-transparent" />

        <motion.div
          animate={{ opacity: staged && scene > 0 ? 0 : 1, y: staged && scene > 0 ? -24 : 0 }}
          transition={{ duration: reduce ? 0 : 0.5, ease }}
          inert={staged && scene > 0}
          className="absolute inset-x-0 bottom-0 mx-auto flex max-w-[1280px] items-end justify-between gap-16 px-10 pb-16 lg:px-16"
        >
          <div>
          <motion.div {...reveal(0.35)}>
            {detail?.logo ?? film.logo ? (
              <Image
                src={(detail?.logo ?? film.logo)!}
                alt={film.title}
                width={560}
                height={220}
                className="h-auto max-h-36 w-auto max-w-[480px] object-contain object-left"
              />
            ) : (
              <h1 className="max-w-[16ch] text-balance text-6xl font-extralight leading-[1.02] tracking-tight lg:text-8xl">
                {film.title}
              </h1>
            )}
            <p className="mt-6 text-base font-light tabular-nums text-white/75">{meta}</p>
            {(detail?.tagline ?? film.tagline) && (
              <p className="mt-5 max-w-[42ch] text-xl font-light leading-relaxed text-white/90">{detail?.tagline ?? film.tagline}</p>
            )}
          </motion.div>
          <motion.div {...reveal(0.5)} ref={actions} className="relative mt-9 flex items-center gap-3">
            {open === "verdict" && <VerdictPanel film={film} entry={entry} meta={taste} onClose={() => setOpen(null)} />}
            {open === "list" && <ListPanel film={film} />}
            <button
              type="button"
              onClick={() => library.toggleSaved(film, taste)}
              className="flex items-center gap-2 rounded-full bg-white px-7 py-3.5 text-[15px] font-medium text-black transition-transform active:scale-[0.98]"
            >
              {saved ? <Check size={18} weight="bold" /> : <Plus size={18} weight="bold" />}
              {saved ? "On your watchlist" : "Add to watchlist"}
            </button>
            <button
              type="button"
              aria-label="Add to a list"
              title="Add to a list"
              aria-expanded={open === "list"}
              onClick={() => setOpen(open === "list" ? null : "list")}
              className={`${round} ${open === "list" ? "!bg-white !text-black" : ""}`}
            >
              <ListPlus size={20} />
            </button>
            <button
              type="button"
              aria-label="Watched"
              title="Watched"
              aria-pressed={watched}
              aria-expanded={open === "verdict"}
              onClick={() => {
                if (!watched) library.toggleWatched(film, taste);
                setOpen(open === "verdict" ? null : "verdict");
              }}
              className={`${round} ${watched ? "!bg-white !text-black" : ""}`}
            >
              <Check size={20} />
            </button>
            <button type="button" aria-label="Loved it" title="Loved it" aria-pressed={rating === "love"} onClick={() => library.setRating(film, "love", taste)} className={`${round} ${rating === "love" ? "!bg-white !text-black" : ""}`}>
              <Heart size={20} weight={rating === "love" ? "fill" : "regular"} />
            </button>
            <button type="button" aria-label="Not for me" title="Not for me" aria-pressed={rating === "pass"} onClick={() => library.setRating(film, "pass", taste)} className={`${round} ${rating === "pass" ? "!bg-white !text-black" : ""}`}>
              <X size={20} />
            </button>
            {entry?.verdict !== undefined && <span className="ml-2 text-[15px] font-light text-white/75">{VERDICTS[entry.verdict]}</span>}
          </motion.div>
          </div>

          {detail && (
            <motion.div {...reveal(0.65)} className="hidden w-[340px] shrink-0 lg:block">
              {detail.score ? (
                <div className="mb-6">
                  <p className="text-6xl font-extralight tabular-nums">
                    {detail.score}
                    <span className="text-xl text-white/50">/10</span>
                  </p>
                  <p className="mt-1 text-sm font-light text-white/60">TMDB, {detail.votes?.toLocaleString("en-CA")} votes</p>
                </div>
              ) : null}
              <dl className="grid grid-cols-[92px_1fr] gap-x-4 gap-y-3 text-[15px]">
                {detail.directors.length > 0 && (
                  <>
                    <dt className="font-light text-white/50">Directed by</dt>
                    <dd className="text-white/90">{detail.directors.map((d, i) => (<span key={d.id}>{i > 0 && ", "}<PersonLink id={d.id} name={d.name} go={go} /></span>))}</dd>
                  </>
                )}
                {detail.cast.length > 0 && (
                  <>
                    <dt className="font-light text-white/50">Starring</dt>
                    <dd className="text-white/90">{detail.cast.slice(0, 3).map((c, i) => (<span key={c.id}>{i > 0 && ", "}<PersonLink id={c.id} name={c.name} go={go} /></span>))}</dd>
                  </>
                )}
              </dl>
              <WatchLine detail={detail} />
            </motion.div>
          )}
        </motion.div>

        {staged && detail && (
          <>
            <div className="pointer-events-none absolute inset-0 mx-auto flex max-w-[1280px] items-center px-16">
              <AnimatePresence mode="wait" initial={false}>
                {scene > 0 && (
                  <motion.div
                    key={scene}
                    initial={reduce ? false : { opacity: 0, y: 26 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -18 }}
                    transition={{ duration: reduce ? 0 : 0.45, ease }}
                    className="pointer-events-auto w-full"
                  >
                    <MoreScene film={film} detail={detail} />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            <div className="absolute inset-x-0 bottom-8 z-20 flex flex-col items-center gap-3">
              <motion.p aria-hidden="true" initial={false} animate={{ opacity: scene === 0 ? 1 : 0 }} className="text-sm font-light text-white/60">
                Scroll for more
              </motion.p>
              <div className="flex gap-2">
                {SCENES.map((name, i) => (
                  <button key={name} type="button" aria-label={name === "More" ? "Show more about this film" : "Show the essentials"} aria-current={i === scene ? "step" : undefined} onClick={() => jump(i)} className="grid h-5 w-8 place-items-center">
                    <span className={`h-0.5 rounded-full transition-all ${i === scene ? "w-8 bg-white" : "w-5 bg-white/40"}`} />
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </section>
      </div>

      <div className="relative z-10 mx-auto max-w-[1280px] px-10 pb-32 pt-12 lg:px-16">
        <div className="grid gap-20 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-24">
          <div className="flex flex-col gap-24">
            {!(staged && film.overview) && (
            <Section title="Story">
              <p className="max-w-[62ch] text-xl font-light leading-[1.7] text-white/85">{film.overview}</p>
            </Section>
            )}

            {/* On wide screens the pinned screens already show streaming, the feel and the main cast, so only what they leave out appears here. */}
            {detail && (staged ? <WhereToWatch detail={detail} kinds={["Rent", "Buy"]} /> : <WhereToWatch detail={detail} />)}

            {(!staged || (detail?.cast.length ?? 0) > 5) && (
            <Section title={staged ? "Also in the cast" : "Cast"}>
              {detail ? (
                <ul className="grid grid-cols-2 gap-x-10 gap-y-6 xl:grid-cols-3">
                  {(staged ? detail.cast.slice(5) : detail.cast).map((c) => (
                    <li key={c.id + c.role}>
                      <a href={`/person/${c.id}`} onClick={(e) => { e.preventDefault(); go(`/person/${c.id}`); }} className="group flex items-center gap-4">
                        {c.photo && (
                          <span className="relative size-12 shrink-0 overflow-hidden rounded-full bg-surface">
                            <Image src={c.photo} alt="" fill sizes="48px" className="object-cover" />
                          </span>
                        )}
                        <span className="min-w-0">
                          <span className="block truncate text-base text-white/90 group-hover:underline group-hover:decoration-white/30 group-hover:underline-offset-4">{c.name}</span>
                          <span className="block truncate text-sm font-light text-white/50">{c.role}</span>
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="grid grid-cols-2 gap-x-10 gap-y-6 xl:grid-cols-3">
                  {Array.from({ length: 6 }, (_, i) => (
                    <Skeleton key={i} className="h-11" />
                  ))}
                </div>
              )}
            </Section>
            )}

            {detail && !staged && <Feel detail={detail} />}
          </div>

          <aside className="lg:sticky lg:top-12 lg:self-start">
            <div className="relative mx-auto aspect-[2/3] w-full max-w-[320px] overflow-hidden rounded-[14px] bg-surface ring-1 ring-white/10">
              {film.poster && <Image src={film.poster} alt={`${film.title} poster`} fill sizes="320px" className="object-cover object-top" />}
            </div>

            {detail ? (
              <div className="mx-auto mt-10 max-w-[320px]">
                <dl className="grid grid-cols-[100px_1fr] gap-x-4 gap-y-4 text-[15px]">
                  {detail.language && (
                    <>
                      <dt className="font-light text-white/45">Language</dt>
                      <dd className="text-white/90">{detail.language}</dd>
                    </>
                  )}
                  {runtime ? (
                    <>
                      <dt className="font-light text-white/45">Runtime</dt>
                      <dd className="tabular-nums text-white/90">{runtime} min</dd>
                    </>
                  ) : null}
                  {detail.releaseDate && (
                    <>
                      <dt className="font-light text-white/45">Released</dt>
                      <dd className="tabular-nums text-white/90">{releaseLabel(detail.releaseDate)}</dd>
                    </>
                  )}
                  {detail.certification && (
                    <>
                      <dt className="font-light text-white/45">Rated</dt>
                      <dd className="text-white/90">{detail.certification}</dd>
                    </>
                  )}
                  {detail.countries.length > 0 && (
                    <>
                      <dt className="font-light text-white/45">Country</dt>
                      <dd className="text-white/90">{detail.countries.join(", ")}</dd>
                    </>
                  )}
                </dl>
              </div>
            ) : (
              <div className="mx-auto mt-10 flex max-w-[320px] flex-col gap-4">
                <Skeleton className="h-12 w-24" />
                <Skeleton className="h-5" />
                <Skeleton className="h-5" />
                <Skeleton className="h-5" />
              </div>
            )}
          </aside>
        </div>

        {detail && detail.similar.length > 0 && (
          <section className="mt-28">
            <h2 className="mb-6 text-3xl font-light tracking-tight">More like this</h2>
            <div className="no-scrollbar -mx-2 flex gap-5 overflow-x-auto px-2 pb-4 pt-2">
              {detail.similar.map((f) => (
                <PosterCard key={f.id} film={f} />
              ))}
            </div>
          </section>
        )}

        <p className="mt-24 text-sm font-light text-white/40">
          {isSample ? "Sample data from public-domain films." : "Movie data from TMDB. This product is not endorsed or certified by TMDB."}
        </p>
      </div>
    </div>
  );
}
