"use client";

import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react";
import { coreRows, exploreRows, useFeed } from "@/lib/use-feed";
import type { FeedSection } from "@/lib/sync-types";
import { PosterCard } from "./poster-card";
import { WhyThis } from "./why-this";

const tune = "text-[15px] text-white/60 underline decoration-white/25 underline-offset-4 hover:text-white";
const SHOWN = 7;

/** A row of a few films, ending in a tile that opens the whole of Made for you. */
function Row({ s, all }: { s: FeedSection; all?: boolean }) {
  const films = all ? s.films : s.films.slice(0, SHOWN);
  return (
    <section className="mb-14">
      <h3 className="flex items-center gap-2 text-3xl font-light tracking-tight">
        {s.title}
        <WhyThis reason={s.reason} />
      </h3>
      <div className="no-scrollbar -mx-2 mt-6 flex gap-5 overflow-x-auto px-2 pb-4 pt-2">
        {films.map((f) => (
          <PosterCard key={f.id} film={f} />
        ))}
        {!all && s.films.length > SHOWN && (
          <Link href="/for-you" className="group grid aspect-[2/3] w-[176px] shrink-0 place-items-center rounded-[14px] bg-white/[0.06] ring-1 ring-white/10 transition-colors hover:bg-white/[0.12]">
            <span className="flex items-center gap-2 text-[15px] text-white/85">
              More <ArrowRight size={16} />
            </span>
          </Link>
        )}
      </div>
    </section>
  );
}

/** "Made for you" between the hero and the catalogue: a few films from each steady row, and More for all of them. */
export function ForYou() {
  const { feed, member, active, positive } = useFeed();
  if (!active) return null;

  if (!feed?.personalised) {
    return (
      <section className="mx-auto max-w-[1600px] px-4 md:px-10 pt-16 lg:px-16">
        <p className="max-w-[56ch] text-xl font-light leading-relaxed text-white/70">
          {member && positive < 5 ? `Love or save ${5 - positive} more ${5 - positive === 1 ? "film" : "films"} and this page starts to fit you. ` : "Getting your picks ready. "}
          <Link href="/preferences" className={tune}>
            Or tell us what you like now
          </Link>
        </p>
      </section>
    );
  }

  return (
    <div className="mx-auto max-w-[1600px] px-4 md:px-10 pt-16 lg:px-16">
      <div className="mb-10 flex items-baseline justify-between gap-6">
        <h2 className="text-4xl font-extralight tracking-tight">Made for you</h2>
        <div className="flex items-baseline gap-8">
          <Link href="/for-you" className={tune}>
            More
          </Link>
          <Link href="/preferences" className={tune}>
            Tune your picks
          </Link>
        </div>
      </div>
      {coreRows(feed).map((s) => (
        <Row key={s.id} s={s} />
      ))}
    </div>
  );
}

/** Rows that follow what you looked at last and change every visit, at the foot of Discover. */
export function Explore() {
  const { feed, member } = useFeed();
  const rows = exploreRows(feed);
  if (!member || !rows.length) return null;
  return (
    <div className="mx-auto max-w-[1600px] px-4 md:px-10 pb-24 pt-8 lg:px-16">
      <div className="mb-10">
        <h2 className="text-4xl font-extralight tracking-tight">Keep exploring</h2>
        <p className="mt-2 text-base font-light text-white/50">Follows what you liked last, and changes every time you come back.</p>
      </div>
      {rows.map((s) => (
        <Row key={s.id} s={s} all />
      ))}
    </div>
  );
}

/** The whole of Made for you: every steady row, with all its films. */
export function ForYouPage() {
  const { feed, active, member, positive } = useFeed();
  const rows = coreRows(feed);
  return (
    <main className="mx-auto min-h-[100dvh] max-w-[1600px] px-4 md:px-10 pb-32 pt-40 lg:px-16">
      <div className="mb-14 flex items-baseline justify-between gap-6">
        <div>
          <h1 className="text-6xl font-extralight tracking-tight">Made for you</h1>
          <p className="mt-5 max-w-[60ch] text-xl font-light leading-relaxed text-white/70">Built from what you loved, saved and rated, and what you told us you like. Films you have watched or turned down are left out.</p>
        </div>
        <Link href="/preferences" className={tune}>
          Tune your picks
        </Link>
      </div>
      {!active ? (
        <div className="max-w-[48ch] py-8">
          <p className="text-4xl font-extralight leading-tight tracking-tight text-white/80">Sign in and your picks start here.</p>
          <p className="mt-4 text-lg font-light text-white/50">Love, save and rate a few films and this page fits you better with every one.</p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href="/sign-up" className="rounded-full bg-white px-7 py-3 text-[15px] font-medium text-black transition-transform active:scale-[0.98]">
              Create an account
            </Link>
            <Link href="/sign-in" className="rounded-full px-7 py-3 text-[15px] text-white/85 ring-1 ring-white/20 hover:bg-white/10">
              Sign in
            </Link>
            <Link href="/preferences" className={`${tune} ml-3`}>
              Or tell us what you like
            </Link>
          </div>
        </div>
      ) : !feed ? (
        <p className="text-xl font-light text-white/60">Getting your picks ready.</p>
      ) : !feed.personalised || !rows.length ? (
        <p className="max-w-[56ch] text-xl font-light leading-relaxed text-white/70">
          {member && positive < 5 ? `Love or save ${5 - positive} more ${5 - positive === 1 ? "film" : "films"} and this page starts to fit you. ` : ""}
          <Link href="/preferences" className={tune}>
            Or tell us what you like now
          </Link>
        </p>
      ) : (
        rows.map((s) => (
          <section key={s.id} className="mb-16">
            <h2 className="flex items-center gap-2 text-3xl font-light tracking-tight">
              {s.title}
              <WhyThis reason={s.reason} />
            </h2>
            <div className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(176px,1fr))] gap-x-5 gap-y-10">
              {s.films.map((f) => (
                <PosterCard key={f.id} film={f} width={176} />
              ))}
            </div>
          </section>
        ))
      )}
    </main>
  );
}
