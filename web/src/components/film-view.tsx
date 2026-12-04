"use client";

import Image from "next/image";
import Link from "next/link";
import { type ReactNode } from "react";
import { motion, useMotionValueEvent, useReducedMotion, useScroll, useTransform, type MotionValue } from "motion/react";
import { ArrowLeft, Play, ShareNetwork } from "@phosphor-icons/react";
import { MOODS, REGIONS, type Film, type FilmDetail, type Provider } from "@/lib/types";
import { useLibrary } from "@/lib/library";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSettings } from "@/lib/settings";
import { useWide } from "@/lib/use-wide";
import { PosterCard } from "./poster-card";
import { useFilmOpener } from "./film-provider";
import { SaveMenu } from "./save-menu";
import { ShowtimesLink } from "./showtimes-link";
import { YourTake } from "./your-take";
import { FilmFriends, KeepPrivate } from "./film-friends";
import { FinishSheet, WatchingButton, WatchingNote } from "./watching";
import { tile } from "./controls";
import { ProviderLogo } from "./provider-tile";
import { share } from "@/lib/share";
import { TrailerDialog } from "./trailer-dialog";
import { CastSheet, FullCastButton, PersonRow, STARRING } from "./cast-sheet";
import { AwardsLine } from "./awards";

const ease = [0.16, 1, 0.3, 1] as const;

// Behind the words on a film's hero, the picture melts into a soft, deeper blur of its own colours, so white text reads even on a white picture
// and nothing turns flat grey. Every fade follows an eased curve down to nothing, so no edge shows. 12 12 15 is the ground colour.
const FROM_LEFT = "linear-gradient(to right, rgb(12 12 15 / .64) 0%, rgb(12 12 15 / .48) 16%, rgb(12 12 15 / .3) 32%, rgb(12 12 15 / .14) 48%, rgb(12 12 15 / .045) 63%, transparent 76%)";
const FROM_BOTTOM = "linear-gradient(to top, rgb(12 12 15 / .96) 0%, rgb(12 12 15 / .74) 10%, rgb(12 12 15 / .47) 22%, rgb(12 12 15 / .26) 34%, rgb(12 12 15 / .12) 46%, rgb(12 12 15 / .035) 58%, transparent 68%)";
// On a narrow screen the title, tagline and two rows of buttons reach much higher up, so the shade does too.
const FROM_BOTTOM_TALL = "linear-gradient(to top, rgb(12 12 15 / .96) 0%, rgb(12 12 15 / .82) 15%, rgb(12 12 15 / .62) 30%, rgb(12 12 15 / .42) 43%, rgb(12 12 15 / .23) 54%, rgb(12 12 15 / .09) 65%, rgb(12 12 15 / .025) 74%, transparent 82%)";
const ALONG_BOTTOM_TALL = "linear-gradient(to top, #000 0%, rgb(0 0 0 / .86) 18%, rgb(0 0 0 / .62) 32%, rgb(0 0 0 / .38) 44%, rgb(0 0 0 / .18) 55%, rgb(0 0 0 / .05) 65%, transparent 74%)";
const pool = (size: string, at: string) => `radial-gradient(${size} at ${at}, #000 0%, rgb(0 0 0 / .95) 26%, rgb(0 0 0 / .78) 43%, rgb(0 0 0 / .52) 59%, rgb(0 0 0 / .27) 74%, rgb(0 0 0 / .09) 87%, transparent 100%)`;
const column = "max(0px, (100% - 1280px) / 2)"; // the empty space beside the 1280px column the words sit in
// Where the blur gathers on the first screen: low along the bottom, and behind the score, credits and services. The picture stays sharp everywhere else.
const ALONG_BOTTOM = "linear-gradient(to top, #000 0%, rgb(0 0 0 / .84) 9%, rgb(0 0 0 / .56) 18%, rgb(0 0 0 / .3) 27%, rgb(0 0 0 / .12) 36%, rgb(0 0 0 / .03) 44%, transparent 50%)";
const AROUND_WORDS = `${ALONG_BOTTOM}, ${pool("540px 460px", `calc(100% - ${column} - 220px) calc(100% - 220px)`)}`; // wide screens only: narrow ones have no right-hand column
// And on the second screen: down both sides, under the story and the cast, leaving the middle of the picture sharp.
const BESIDE = [
  "linear-gradient(to right, #000 0%, #000 24%, rgb(0 0 0 / .82) 34%, rgb(0 0 0 / .48) 43%, rgb(0 0 0 / .18) 50%, rgb(0 0 0 / .04) 55%, transparent 59%)",
  "linear-gradient(to left, #000 0%, #000 18%, rgb(0 0 0 / .8) 28%, rgb(0 0 0 / .46) 36%, rgb(0 0 0 / .17) 43%, rgb(0 0 0 / .04) 48%, transparent 52%)",
].join(", ");
// The shade from the left eases off towards the top, where there are no words, so the top of the picture stays bright.
const EASE_UP = "linear-gradient(to top, #000 35%, rgb(0 0 0 / .86) 58%, rgb(0 0 0 / .68) 80%, rgb(0 0 0 / .58) 100%)";
// A faint glow of shadow around the words themselves, which lets the shade behind them stay light.
const lifted = "[text-shadow:0_1px_2px_rgb(0_0_0/0.35),0_0_28px_rgb(0_0_0/0.45)]";

/** A blurred, deepened copy of the hero picture, showing only where the mask lets it. It zooms with the sharp one beneath, and waits `delay` seconds so it never shows ahead of a picture still flying in. */
function Dusk({ src, mask, zoom, delay = 0 }: { src: string; mask: string; zoom: MotionValue<number>; delay?: number }) {
  return (
    <motion.div aria-hidden="true" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, ease, delay }} className="film-chrome pointer-events-none absolute inset-0 overflow-hidden" style={{ maskImage: mask, WebkitMaskImage: mask }}>
      <motion.div className="absolute inset-0" style={{ scale: zoom }}>
        {/* the same small file as the ambient layer, so it costs no extra download; scaled up a touch so the blur has no pale rim */}
        <Image src={src} alt="" fill loading="eager" sizes="25vw" className="scale-[1.07] object-cover object-top [filter:blur(11px)_saturate(1.4)_brightness(0.48)]" />
      </motion.div>
    </motion.div>
  );
}

const round =
  "grid size-12 place-items-center rounded-full bg-white/10 text-white ring-1 ring-white/15 backdrop-blur-md transition-colors hover:bg-white/20";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-4 text-[22px] font-light leading-7 tracking-tight lg:text-[28px] lg:leading-[34px]">{title}</h2>
      {children}
    </section>
  );
}

function WhereToWatch({ detail }: { detail: FilmDetail }) {
  const { region, services } = useSettings();
  const a = detail.availability[region];
  const groups: { label: string; list: Provider[] }[] = a
    ? [
        { label: "Stream", list: a.flatrate },
        { label: "Free", list: [...a.free, ...a.ads.filter((p) => !a.free.some((f) => f.id === p.id))] },
        { label: "Rent", list: a.rent },
        { label: "Buy", list: a.buy },
      ].filter((g) => g.list.length)
    : [];
  const mine = a ? [...a.flatrate, ...a.free, ...a.ads].filter((p) => services.includes(p.id)) : [];
  const regionName = REGIONS.find((r) => r.code === region)?.name ?? region;

  return (
    <Section title="Where to watch">
      {detail.inTheatres?.includes(region) && (
        <div className="mb-4 grid grid-cols-[56px_1fr] items-center gap-3">
          <h3 className="text-sm font-light text-white/50">Cinema</h3>
          <p className="text-[15px] text-white/90">
            In theatres now in {regionName}. <ShowtimesLink title={detail.title} className="ml-2">Showtimes near me</ShowtimesLink>
          </p>
        </div>
      )}
      {groups.length === 0 ? (
        <p className="max-w-[48ch] text-[15px] font-light text-white/60">Not available to stream, rent or buy in {regionName} right now.</p>
      ) : (
        <>
          {services.length > 0 && (
            <p className="mb-4 text-[17px] font-light text-white/90">
              {mine.length ? `On ${[...new Set(mine.map((p) => p.name))].join(" and ")}, in your services.` : "Not on any of your services."}
            </p>
          )}
          <div className="flex flex-col gap-3">
            {groups.map((g) => (
              <div key={g.label} className="grid items-start gap-2 sm:grid-cols-[56px_1fr] sm:gap-3">
                <h3 className="text-[13px] font-light text-white/55 sm:pt-4">{g.label}</h3>
                <ul className="flex flex-wrap gap-2">
                  {g.list.map((p) => (
                    <li
                      key={p.id}
                      className={`flex h-[52px] items-center gap-2.5 rounded-full pl-2 pr-[18px] ring-1 ${services.includes(p.id) ? "bg-white/[0.12] ring-white/50" : "bg-white/[0.04] ring-white/10"}`}
                    >
                      <ProviderLogo p={p} size={36} />
                      <span className="text-[15px] text-white/90">{p.name}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </>
      )}
      <p className="mt-3 text-[13px] font-light text-white/55">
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
  const inCinemas = !!detail.inTheatres?.includes(region);
  return (
    <div className="mt-8">
      {inCinemas && (
        <div className="mb-6">
          <p className="text-sm font-light text-white/70">In theatres now</p>
          <ShowtimesLink title={detail.title} className="mt-2 !text-white">Showtimes near me</ShowtimesLink>
        </div>
      )}
      <p className="text-sm font-light text-white/70">{mine.length ? "On your services" : streaming.length ? `Streaming in ${country}` : `In ${country}`}</p>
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
function MoreScene({ film, detail, onCast }: { film: Film; detail: FilmDetail; onCast: () => void }) {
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
  const kicker = "mb-5 text-sm font-normal text-white/75";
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
        <p className="mt-4 text-xs font-light text-white/65">{v ? "Tags are written by AI from the film's description and can be wrong." : "Mood tags are a best guess for now."}</p>
      </div>
      {detail.cast.length > 0 && (
        <div className="w-[380px] shrink-0">
          <p className={kicker}>Starring</p>
          <ul className="flex flex-col gap-5">
            {detail.cast.slice(0, STARRING).map((c) => (
              <li key={c.id + c.role}>
                <PersonRow p={c} go={go} large />
              </li>
            ))}
          </ul>
          <FullCastButton detail={detail} onOpen={onCast} />
        </div>
      )}
    </div>
  );
}

function Skeleton({ className }: { className: string }) {
  return <div className={`animate-pulse rounded-md bg-white/[0.06] ${className}`} />;
}

const SHOWN = 7;

/** A row of a few films that ends in a More tile; More opens the whole row as a grid, and Show less folds it back. */
function FilmRow({ title, reason, films }: { title: string; reason: string; films: Film[] }) {
  const [open, setOpen] = useState(false);
  const more = films.length > SHOWN;
  return (
    <section>
      <div className="flex items-baseline justify-between gap-6">
        <div>
          <h2 className="text-3xl font-light tracking-tight">{title}</h2>
          {reason && <p className="mt-2 text-base font-light text-white/50">{reason}</p>}
        </div>
        {more && open && (
          <button type="button" onClick={() => setOpen(false)} className="text-[15px] text-white/60 underline decoration-white/25 underline-offset-4 hover:text-white">
            Show less
          </button>
        )}
      </div>
      {open ? (
        <div className="mt-8 grid grid-cols-[repeat(auto-fill,minmax(176px,1fr))] gap-x-5 gap-y-10">
          {films.map((f) => (
            <PosterCard key={f.id} film={f} />
          ))}
        </div>
      ) : (
        <div className="no-scrollbar -mx-2 mt-8 flex gap-5 overflow-x-auto px-2 pb-4 pt-2">
          {films.slice(0, SHOWN).map((f) => (
            <PosterCard key={f.id} film={f} />
          ))}
          {more && (
            <button type="button" onClick={() => setOpen(true)} className="grid aspect-[2/3] w-[176px] shrink-0 place-items-center rounded-[14px] bg-white/[0.06] text-[15px] text-white/85 ring-1 ring-white/10 transition-colors hover:bg-white/[0.12]">
              More
            </button>
          )}
        </div>
      )}
    </section>
  );
}

export function FilmView({
  film,
  detail,
  layoutId,
  lead = 0,
  onHeroReady,
  onBack,
  isSample,
}: {
  film: Film;
  detail: FilmDetail | null;
  layoutId?: string;
  lead?: number; // seconds to hold the title reveal while a picture is still growing into this page
  onHeroReady?: () => void; // the hero picture has loaded
  onBack: () => void;
  isSample?: boolean;
}) {
  const reduce = useReducedMotion();
  const entry = useLibrary()[film.id];
  const moods = detail?.moods ?? [];
  const taste = { moods, directors: detail?.directors.map((d) => d.name) };
  const { go } = useFilmOpener();
  const [castOpen, setCastOpen] = useState(false);
  const [trailerOpen, setTrailerOpen] = useState(false);

  // The scroll stage: on wide screens the hero stays pinned while scrolling swaps the scene on top of the picture.
  const stage = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLElement | null>(null);
  const wide = useWide();
  const [scene, setScene] = useState(0);
  useLayoutEffect(() => {
    scroller.current = scrollParent(stage.current) ?? document.documentElement; // the page itself scrolls on a direct visit
  }, []);
  const { scrollYProgress } = useScroll({ target: stage, container: scroller, offset: ["start start", "end end"] });
  useMotionValueEvent(scrollYProgress, "change", (p) => setScene(wide && detail && p >= 0.6 ? 1 : 0));
  // Everything on the pinned hero is tied to how far the person has scrolled through it (0 to 1), so changing screens is one continuous motion.
  const zoom = useTransform(scrollYProgress, [0, 1], [1, reduce ? 1 : 1.1]);
  const firstOpacity = useTransform(scrollYProgress, [0, 0.4], [1, 0]);
  const firstY = useTransform(scrollYProgress, [0, 0.5], [0, reduce ? 0 : -48]);
  const secondOpacity = useTransform(scrollYProgress, [0.45, 0.95], [0, 1]);
  const secondY = useTransform(scrollYProgress, [0.45, 1], [reduce ? 0 : 48, 0]);
  const scrimOpacity = useTransform(scrollYProgress, [0.1, 0.7], [0, 1]);
  const staged = wide && !!detail;
  // The pinned hero rests on its two screens and the page below by the browser's own snapping: no scroll hijacking, and it gives way if you keep going.
  useEffect(() => {
    const el = scroller.current;
    if (!staged || !el) return;
    el.style.scrollSnapType = "y proximity";
    return () => {
      el.style.scrollSnapType = "";
    };
  }, [staged]);

  const runtime = detail?.runtime ?? film.runtime;
  const timed = { ...film, runtime: runtime ?? undefined }; // "watching now" lasts the film's length
  const shareFilm = () => share(`${location.origin}/film/${film.id}`, film.title, film.thumb ?? film.poster);
  const meta = [film.year || null, runtime ? `${runtime} min` : null, detail?.certification, detail?.genres.slice(0, 3).join(", ")]
    .filter(Boolean)
    .join(" · ");
  const heroSrc = film.backdrop ?? film.thumb;
  const reveal = (delay: number) => ({
    initial: reduce ? false : { opacity: 0, y: 22 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.6, ease, delay: delay + lead },
  });

  return (
    <div className="relative">
      {/* Ambient layer: the backdrop blurred, so the page below the header takes the film's colour. */}
      {heroSrc && (
        <motion.div
          aria-hidden="true"
          className="film-chrome pointer-events-none fixed inset-0 z-0 overflow-hidden"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 1.2, delay: 0.3 + lead }}
        >
          <Image src={heroSrc} alt="" fill sizes="25vw" className="scale-125 object-cover opacity-50 blur-[60px] saturate-150" />
          <div className="absolute inset-0 bg-ground/45" />
        </motion.div>
      )}

      <button
        type="button"
        onClick={onBack}
        aria-label="Back"
        title="Back"
        className="film-chrome fixed left-10 top-6 z-30 grid size-12 place-items-center rounded-full bg-black/55 text-white ring-1 ring-white/10 backdrop-blur-xl transition-colors hover:bg-black/70"
      >
        <ArrowLeft size={20} />
      </button>

      <div ref={stage} className="relative z-10 lg:h-[200dvh]">
      <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 hidden h-px snap-start lg:block" />
      <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-[100dvh] hidden h-px snap-start lg:block" />
      <section className="relative z-10 h-[100dvh] min-h-[680px] overflow-hidden lg:sticky lg:top-0">
        <motion.div
          layoutId={layoutId}
          style={{ borderRadius: 0 }}
          transition={{ layout: { duration: 0.6, ease: [0.32, 0.72, 0, 1] } }}
          className="absolute inset-0 overflow-hidden bg-surface"
        >
          <motion.div className="absolute inset-0" style={{ scale: zoom }}>
            {heroSrc && <Image src={heroSrc} alt="" fill priority sizes="100vw" onLoad={onHeroReady} className="object-cover object-top" />}
          </motion.div>
        </motion.div>

        {heroSrc && <Dusk src={heroSrc} mask={wide ? AROUND_WORDS : ALONG_BOTTOM_TALL} zoom={zoom} delay={0.15 + lead} />}
        <div aria-hidden="true" className="film-chrome absolute inset-0" style={{ backgroundImage: FROM_LEFT, maskImage: EASE_UP, WebkitMaskImage: EASE_UP }} />
        {/* While scenes play, the picture stays sharp in the middle and the sides blur and darken so text is readable on any film. */}
        <motion.div aria-hidden="true" style={{ opacity: staged ? scrimOpacity : 0 }} className="film-chrome pointer-events-none absolute inset-0">
          {heroSrc && staged && <Dusk src={heroSrc} mask={BESIDE} zoom={zoom} />}
          <div className="absolute inset-y-0 left-0 w-[56%] bg-ground/45 [mask-image:linear-gradient(to_right,black_40%,rgb(0_0_0/0.7)_62%,rgb(0_0_0/0.28)_82%,transparent)]" />
          <div className="absolute inset-y-0 right-0 w-[46%] bg-ground/45 [mask-image:linear-gradient(to_left,black_42%,rgb(0_0_0/0.7)_63%,rgb(0_0_0/0.28)_83%,transparent)]" />
        </motion.div>
        {/* two layers chosen by CSS, not by the width read in the browser, so a wide screen never flashes the phone's shade first */}
        <div aria-hidden="true" className="film-chrome absolute inset-0 lg:hidden" style={{ backgroundImage: FROM_BOTTOM_TALL }} />
        <div aria-hidden="true" className="film-chrome absolute inset-0 hidden lg:block" style={{ backgroundImage: FROM_BOTTOM }} />

        <motion.div
          style={staged ? { opacity: firstOpacity, y: firstY } : undefined}
          inert={staged && scene > 0}
          className="film-chrome absolute inset-x-0 bottom-0 mx-auto flex max-w-[1280px] items-end justify-between gap-16 px-4 md:px-10 pb-16 lg:px-16"
        >
          <div>
          <motion.div {...reveal(0.35)} className={lifted}>
            {detail?.logo ?? film.logo ? (
              <Image
                src={(detail?.logo ?? film.logo)!}
                alt={film.title}
                width={560}
                height={220}
                priority
                className="h-auto max-h-36 w-auto max-w-[480px] object-contain object-left drop-shadow-[0_6px_28px_rgb(0_0_0/0.45)]"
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
            {detail?.awards && <AwardsLine film={film.title} awards={detail.awards} />}
          </motion.div>
          {/* Phones: keep it or watch its trailer on one row, then what you did with it as tiles. */}
          <motion.div {...reveal(0.5)} className="relative mt-6 flex flex-col gap-2 lg:hidden">
            <div className="flex items-center gap-2">
              <SaveMenu film={film} meta={taste} variant="button" wide />
              {detail?.trailer && (
                <button type="button" aria-label="Play the trailer" title="Trailer" onClick={() => setTrailerOpen(true)} className={`${round} !size-[52px] shrink-0`}>
                  <Play size={18} weight="fill" />
                </button>
              )}
            </div>
            <div className="grid grid-cols-4 gap-2">
              <WatchingButton film={timed} entry={entry} meta={taste} tiles />
              <YourTake film={film} entry={entry} meta={taste} tiles />
              <button type="button" onClick={shareFilm} className={tile(false)}>
                <ShareNetwork size={20} />
                <span>Share</span>
              </button>
            </div>
            <WatchingNote entry={entry} />
          </motion.div>
          <motion.div {...reveal(0.5)} className="relative mt-9 hidden flex-wrap items-center gap-2 lg:flex">
            <SaveMenu film={film} meta={taste} variant="button" />
            {detail?.trailer && (
              <button type="button" onClick={() => setTrailerOpen(true)} className="flex h-12 items-center gap-2 whitespace-nowrap rounded-full bg-white/10 px-6 text-[15px] text-white ring-1 ring-white/15 backdrop-blur-md transition-colors hover:bg-white/20">
                <Play size={16} weight="fill" />
                Trailer
              </button>
            )}
            <button type="button" aria-label="Share this film" title="Share this film" onClick={shareFilm} className={round}>
              <ShareNetwork size={20} />
            </button>
            {/* What you did with the film, apart from what to do with it. */}
            <span aria-hidden="true" className="hidden h-8 w-px bg-white/20 xl:block" />
            {/* moves to the next line as one group where the screen is too narrow for a single row */}
            <div className="flex items-center gap-2">
              <WatchingButton film={timed} entry={entry} meta={taste} />
              <YourTake film={film} entry={entry} meta={taste} />
            </div>
            <div className="basis-full empty:hidden">
              <WatchingNote entry={entry} className="w-fit" />
            </div>
          </motion.div>
          </div>

          {detail && (
            <motion.div {...reveal(0.65)} className={`hidden w-[340px] shrink-0 lg:block ${lifted}`}>
              {detail.score ? (
                <div className="mb-6">
                  <p className="text-6xl font-extralight tabular-nums">
                    {detail.score}
                    <span className="text-xl text-white/70">/10</span>
                  </p>
                  <p className="mt-1 text-sm font-light text-white/75">TMDB, {detail.votes?.toLocaleString("en-CA")} votes</p>
                </div>
              ) : null}
              <dl className="grid grid-cols-[92px_1fr] gap-x-4 gap-y-3 text-[15px]">
                {detail.directors.length > 0 && (
                  <>
                    <dt className="font-light text-white/70">Directed by</dt>
                    <dd className="text-white/90">{detail.directors.map((d, i) => (<span key={d.id}>{i > 0 && ", "}<PersonLink id={d.id} name={d.name} go={go} /></span>))}</dd>
                  </>
                )}
                {detail.cast.length > 0 && (
                  <>
                    <dt className="font-light text-white/70">Starring</dt>
                    <dd className="text-white/90">{detail.cast.slice(0, 3).map((c, i) => (<span key={c.id}>{i > 0 && ", "}<PersonLink id={c.id} name={c.name} go={go} /></span>))}</dd>
                  </>
                )}
              </dl>
              <WatchLine detail={detail} />
              {wide && (
                <div className="mt-6 flex flex-col gap-4">
                  <FilmFriends film={film} limit={3} />
                  <KeepPrivate film={film} entry={entry} meta={taste} />
                </div>
              )}
            </motion.div>
          )}
        </motion.div>

        {detail && (
          <div className="pointer-events-none absolute inset-0 mx-auto hidden max-w-[1280px] items-center px-16 lg:flex">
            <motion.div style={{ opacity: secondOpacity, y: secondY }} inert={scene === 0} className={`w-full ${scene > 0 ? "pointer-events-auto" : "pointer-events-none"}`}>
              <MoreScene film={film} detail={detail} onCast={() => setCastOpen(true)} />
            </motion.div>
          </div>
        )}
      </section>
      </div>

      {/* With the pinned hero, everything about the film is on its two screens, so the rest of the page is just recommendations. */}
      <div className="film-chrome relative z-10 mx-auto max-w-[1280px] snap-start px-4 md:px-10 pb-32 pt-6 lg:flex lg:min-h-[100dvh] lg:flex-col lg:justify-center lg:px-16 lg:py-24">
        <div className="grid gap-20 lg:hidden">
          <div className="flex flex-col gap-10">
            {detail && <WhereToWatch detail={detail} />}
            {!wide && <FilmFriends film={film} />}
            {!wide && <KeepPrivate film={film} entry={entry} meta={taste} />}

            <Section title="Story">
              <p className="max-w-[62ch] text-[17px] font-light leading-7 text-white/85">{film.overview}</p>
            </Section>

            <Section title="Cast">
              {detail ? (
                <>
                  <ul className="grid grid-cols-2 gap-x-10 gap-y-6 xl:grid-cols-3">
                    {detail.cast.slice(0, STARRING).map((c) => (
                      <li key={c.id + c.role}>
                        <PersonRow p={c} go={go} />
                      </li>
                    ))}
                  </ul>
                  <FullCastButton detail={detail} onOpen={() => setCastOpen(true)} />
                </>
              ) : (
                <div className="grid grid-cols-2 gap-x-10 gap-y-6 xl:grid-cols-3">
                  {Array.from({ length: 6 }, (_, i) => (
                    <Skeleton key={i} className="h-11" />
                  ))}
                </div>
              )}
            </Section>

            {detail && <Feel detail={detail} />}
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

        {detail && (detail.more?.length || detail.similar.length > 0) && (
          <div className="mt-28 flex flex-col gap-16 lg:mt-0">
            {(detail.more?.length ? detail.more : [{ id: "like", title: "More like this", reason: "", films: detail.similar }]).map((row) => (
              <FilmRow key={row.id} title={row.title} reason={row.reason} films={row.films} />
            ))}
          </div>
        )}

        <p className="mt-20 text-sm font-light text-white/40">
          {isSample ? "Sample data from public-domain films." : "Movie data from TMDB. This product is not endorsed or certified by TMDB."}
        </p>
      </div>
      <FinishSheet key={film.id} entry={entry} />
      {trailerOpen && detail?.trailer && <TrailerDialog videoKey={detail.trailer} title={film.title} onClose={() => setTrailerOpen(false)} />}
      {detail && <CastSheet open={castOpen} detail={detail} go={go} onClose={() => setCastOpen(false)} />}
    </div>
  );
}
