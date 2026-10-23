"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { loadFeed } from "@/app/sync-actions";
import { loadVisitorFeed } from "@/app/actions";
import { useSyncStatus } from "@/components/sync-provider";
import { useLibrary } from "./library";
import { hasLikes } from "./preferences";
import { usePreferences, useSettings } from "./settings";
import type { Feed, FeedSection } from "./sync-types";

let last: Feed | null = null; // the feed last on screen, so going between Discover and Made for you shows it at once

/** The rows Made for you is built from: steady ones (core) and ones that reshuffle (explore). Not the popular rows, which the catalogue already shows. */
export const coreRows = (feed: Feed | null): FeedSection[] => (feed?.sections ?? []).filter((s) => (s.kind ? s.kind === "core" : !/^(popular-|top-rated|cozy|quick)/.test(s.id)));
export const exploreRows = (feed: Feed | null): FeedSection[] => (feed?.sections ?? []).filter((s) => s.kind === "explore");

/**
 * The personalised feed. A signed-in person gets it from their account (what was learned plus what they said); a visitor gets rows from what they said
 * alone, kept in this browser. It is asked again a moment after their reactions or preferences change, and the rows that reshuffle get a new seed on each visit.
 */
export function useFeed(): { feed: Feed | null; member: boolean; active: boolean; positive: number } {
  const status = useSyncStatus();
  const lib = useLibrary();
  const prefs = usePreferences();
  const { languages } = useSettings();
  const [feed, setFeed] = useState<Feed | null>(last);
  const seed = useRef(""); // new on each visit, so the rows that reshuffle do; chosen when the page is live, not while it is prerendered
  const member = status === "ready";
  const visitor = !member && hasLikes(prefs);

  const signature = useMemo(
    () => Object.entries(lib).map(([id, e]) => `${id}:${e.saved ? 1 : 0}${e.watched ? 1 : 0}${e.verdict ?? "-"}${e.rating ?? "-"}`).sort().join(",") + JSON.stringify(prefs) + (languages ?? []).join(),
    [lib, prefs, languages],
  );
  const positive = useMemo(() => Object.values(lib).filter((e) => e.rating === "love" || e.saved || e.verdict === 2).length, [lib]);

  useEffect(() => {
    if (!member && !visitor) return;
    let live = true;
    const seen = Object.keys(lib).map(Number).filter(Number.isFinite);
    if (!seed.current) seed.current = Math.random().toString(36).slice(2, 8);
    const load = () => (member ? loadFeed(seed.current) : loadVisitorFeed(prefs, languages ?? [], seen));
    const t = setTimeout(() => void load().then((f) => live && f && ((last = f), setFeed(f))), feed ? 1500 : 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the first load is immediate; later ones wait for the signature to settle
  }, [member, visitor, signature]);

  return { feed: member || visitor ? feed : null, member, active: member || visitor, positive };
}
