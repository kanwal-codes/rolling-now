"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { loadFeed } from "@/app/sync-actions";
import { loadVisitorFeed } from "@/app/actions";
import { useLibrary } from "@/lib/library";
import { hasLikes } from "@/lib/preferences";
import { usePreferences, useSettings } from "@/lib/settings";
import type { Feed } from "@/lib/sync-types";
import { PosterCard } from "./poster-card";
import { useSyncStatus } from "./sync-provider";

const tune = "text-[15px] text-white/60 underline decoration-white/25 underline-offset-4 hover:text-white";

/**
 * "Made for you" between the hero and the catalogue. A signed-in person gets rows from their account (taste learned over time plus what they told us);
 * a visitor gets rows from what they told us alone, kept in this browser.
 */
export function ForYou() {
  const status = useSyncStatus();
  const lib = useLibrary();
  const prefs = usePreferences();
  const { languages } = useSettings();
  const [feed, setFeed] = useState<Feed | null>(null);
  const member = status === "ready";
  const visitor = !member && hasLikes(prefs);

  // What the feed depends on: the person's reactions and their stated preferences. Re-asked a moment after they change, not on every click.
  const signature = useMemo(
    () => Object.entries(lib).map(([id, e]) => `${id}:${e.saved ? 1 : 0}${e.watched ? 1 : 0}${e.verdict ?? "-"}${e.rating ?? "-"}`).sort().join(",") + JSON.stringify(prefs) + (languages ?? []).join(),
    [lib, prefs, languages],
  );
  const positive = useMemo(() => Object.values(lib).filter((e) => e.rating === "love" || e.saved || e.verdict === 2).length, [lib]);

  useEffect(() => {
    if (!member && !visitor) return;
    let live = true;
    const seen = Object.keys(lib).map(Number).filter(Number.isFinite);
    const load = () => (member ? loadFeed() : loadVisitorFeed(prefs, languages ?? [], seen));
    const t = setTimeout(() => void load().then((f) => live && setFeed(f)), feed ? 1500 : 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the first load is immediate; later ones wait for the signature to settle
  }, [member, visitor, signature]);

  if (!member && !visitor) return null;

  if (!feed?.personalised) {
    return (
      <section className="mx-auto max-w-[1600px] px-10 pt-16 lg:px-16">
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
    <div className="mx-auto max-w-[1600px] px-10 pt-16 lg:px-16">
      <div className="mb-10 flex items-baseline justify-between gap-6">
        <h2 className="text-4xl font-extralight tracking-tight">Made for you</h2>
        <Link href="/preferences" className={tune}>
          Tune your picks
        </Link>
      </div>
      {feed.sections
        .filter((s) => !s.id.startsWith("popular-") && s.id !== "top-rated" && s.id !== "cozy" && s.id !== "quick")
        .map((s) => (
          <section key={s.id} className="mb-14">
            <h3 className="text-3xl font-light tracking-tight">{s.title}</h3>
            <p className="mt-2 text-base font-light text-white/50">{s.reason}</p>
            <div className="no-scrollbar -mx-2 mt-6 flex gap-5 overflow-x-auto px-2 pb-4 pt-2">
              {s.films.map((f) => (
                <PosterCard key={f.id} film={f} />
              ))}
            </div>
          </section>
        ))}
    </div>
  );
}
