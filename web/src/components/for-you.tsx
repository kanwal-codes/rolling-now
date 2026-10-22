"use client";

import { useEffect, useMemo, useState } from "react";
import { loadFeed } from "@/app/sync-actions";
import { useLibrary } from "@/lib/library";
import type { Feed } from "@/lib/sync-types";
import { PosterCard } from "./poster-card";
import { useSyncStatus } from "./sync-provider";

/** Personalised rows for a signed-in person, between the hero and the catalogue. Shows nothing for visitors. */
export function ForYou() {
  const status = useSyncStatus();
  const lib = useLibrary();
  const [feed, setFeed] = useState<Feed | null>(null);

  // What the feed depends on: the person's reactions. Re-asked a moment after they change, not on every click.
  const signature = useMemo(
    () => Object.entries(lib).map(([id, e]) => `${id}:${e.saved ? 1 : 0}${e.watched ? 1 : 0}${e.verdict ?? "-"}${e.rating ?? "-"}`).sort().join(","),
    [lib],
  );
  const positive = useMemo(() => Object.values(lib).filter((e) => e.rating === "love" || e.saved || e.verdict === 2).length, [lib]);

  useEffect(() => {
    if (status !== "ready") return;
    let live = true;
    const t = setTimeout(() => void loadFeed().then((f) => live && setFeed(f)), feed ? 1500 : 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the first load is immediate; later ones wait for the signature to settle
  }, [status, signature]);

  if (status !== "ready") return null;

  if (!feed?.personalised) {
    return (
      <section className="mx-auto max-w-[1600px] px-10 pt-16 lg:px-16">
        <p className="max-w-[52ch] text-xl font-light leading-relaxed text-white/70">
          {positive >= 5
            ? "Getting your picks ready."
            : `Love or save ${5 - positive} more ${5 - positive === 1 ? "film" : "films"} and this page starts to fit you.`}
        </p>
      </section>
    );
  }

  return (
    <div className="mx-auto max-w-[1600px] px-10 pt-16 lg:px-16">
      {feed.sections
        .filter((s) => !s.id.startsWith("popular-") && s.id !== "top-rated" && s.id !== "cozy" && s.id !== "quick")
        .map((s) => (
          <section key={s.id} className="mb-14">
            <h2 className="text-3xl font-light tracking-tight">{s.title}</h2>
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
