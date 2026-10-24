"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useAccount } from "@/lib/account";
import { library, useLibrary, type Entry, type Verdict } from "@/lib/library";
import { collections, useCollections, type Collection } from "@/lib/collections";
import { getSettings, settings, useSettings, type Settings } from "@/lib/settings";
import { withDefaults } from "@/lib/preferences";
import { resumeSync, suspendSync, syncSuspended } from "@/lib/sync-state";
import type { LocalSnapshot, ServerLibrary, ServerProfile, TitleState } from "@/lib/sync-types";
import type { MoodKey } from "@/lib/types";
import { addToListRemote, createListRemote, deleteListRemote, pushProfile, pushTitle, removeFromListRemote, renameListRemote, syncIn } from "@/app/sync-actions";

/** "off": nobody is signed in (or sign-in is not configured). "loading": the account is being merged and loaded. "ready": changes are being saved to the account. */
export type SyncStatus = "off" | "loading" | "ready";
const Status = createContext<SyncStatus>("off");
export const useSyncStatus = () => useContext(Status);

const titleOf = (e?: Entry): TitleState => ({ saved: !!e?.saved, watched: !!e?.watched, verdict: e?.verdict ?? null, rating: e?.rating ?? null, remind: !!e?.remind });
const profileOf = (s: Settings) => ({
  displayName: s.name?.trim() || null,
  region: s.region,
  services: s.services,
  onboarded: !!s.onboarded,
  languages: s.languages ?? [],
  preferences: withDefaults(s.prefs),
  settings: { reduceMotion: !!s.reduceMotion, noAutoplay: !!s.noAutoplay },
});

function snapshotLocal(): LocalSnapshot {
  const lib = library.snapshot();
  const s = getSettings();
  return {
    library: Object.fromEntries(Object.entries(lib).map(([id, e]) => [id, titleOf(e)])),
    lists: Object.values(collections.snapshot()).map((c) => ({ name: c.name, filmIds: c.films.map((f) => f.id) })),
    settings: { displayName: s.name?.trim() || undefined, region: s.region, services: s.services, onboarded: s.onboarded, languages: s.languages ?? [], preferences: withDefaults(s.prefs) },
  };
}

function applyServer(profile: ServerProfile, data: ServerLibrary) {
  const entries: Record<string, Entry> = {};
  for (const i of data.items) {
    entries[i.film.id] = {
      film: i.film,
      moods: i.moods as MoodKey[],
      directors: i.directors,
      saved: i.saved || undefined,
      watched: i.watched || undefined,
      verdict: (i.verdict ?? undefined) as Verdict | undefined,
      rating: i.rating ?? undefined,
      remind: i.remind || undefined,
      at: i.at,
      watchedAt: i.watchedAt ?? undefined,
    };
  }
  library.replaceAll(entries);
  collections.replaceAll(Object.fromEntries(data.lists.map((l) => [l.id, l])));
  settings.set({
    region: profile.region,
    services: profile.services,
    onboarded: profile.onboarded,
    name: profile.displayName ?? undefined,
    languages: profile.languages,
    prefs: withDefaults(profile.preferences),
    reduceMotion: !!profile.settings.reduceMotion,
    noAutoplay: !!profile.settings.noAutoplay,
  });
}

/**
 * Keeps the browser's library, lists and settings in step with the signed-in account. On sign-in the browser's data is merged into the account (never
 * overwriting it) and the account's data replaces what is local; after that every change is sent to the api. Signed out, nothing here runs.
 */
export function SyncProvider({ children }: { children: ReactNode }) {
  const { signedIn, userId } = useAccount();
  const lib = useLibrary();
  const lists = useCollections();
  const prefs = useSettings();
  const [readyFor, setReadyFor] = useState<string | null>(null);
  const ready = !!userId && readyFor === userId;
  const base = useRef<{ lib: Record<string, Entry>; lists: Record<string, Collection>; profile: string }>({ lib: {}, lists: {}, profile: "" });
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const enqueue = useCallback((job: () => Promise<unknown>) => {
    queue.current = queue.current.then(job).catch(() => {}); // one at a time, in order; a failed save is retried the next time that item changes
  }, []);

  useEffect(() => {
    if (!signedIn || !userId) return;
    let live = true;
    (async () => {
      suspendSync();
      const res = await syncIn(snapshotLocal());
      if (!live) return;
      if (!res.ok) {
        console.warn("Could not sync with your account:", res.error);
        return;
      }
      applyServer(res.profile, res.library);
      base.current = { lib: library.snapshot(), lists: collections.snapshot(), profile: JSON.stringify(profileOf(getSettings())) };
      resumeSync();
      setReadyFor(userId);
    })();
    return () => {
      live = false;
    };
  }, [signedIn, userId]);

  useEffect(() => {
    if (!ready || syncSuspended()) return;
    const prev = base.current.lib;
    for (const id of new Set([...Object.keys(prev), ...Object.keys(lib)])) {
      const a = titleOf(prev[id]);
      const b = titleOf(lib[id]);
      if (JSON.stringify(a) !== JSON.stringify(b)) enqueue(() => pushTitle(id, b));
    }
    base.current.lib = lib;
  }, [lib, ready, enqueue]);

  useEffect(() => {
    if (!ready || syncSuspended()) return;
    const prev = base.current.lists;
    for (const id of new Set([...Object.keys(prev), ...Object.keys(lists)])) {
      const a = prev[id];
      const b = lists[id];
      if (a && !b) enqueue(() => deleteListRemote(id));
      else if (!a && b) {
        enqueue(async () => {
          const made = await createListRemote(b.name, b.films.map((f) => f.id));
          if (!made) return;
          // the account gave the list its own id: swap it in without sending that swap back
          const now = collections.snapshot();
          const local = now[id];
          if (!local) return;
          suspendSync();
          const { [id]: _local, ...rest } = now;
          void _local;
          collections.replaceAll({ ...rest, [made.id]: { ...local, id: made.id } });
          base.current.lists = collections.snapshot();
          resumeSync();
          for (const f of local.films) if (!made.films.some((m) => m.id === f.id)) await addToListRemote(made.id, f.id);
        });
      } else if (a && b) {
        if (a.name !== b.name) enqueue(() => renameListRemote(id, b.name));
        for (const f of b.films) if (!a.films.some((x) => x.id === f.id)) enqueue(() => addToListRemote(id, f.id));
        for (const f of a.films) if (!b.films.some((x) => x.id === f.id)) enqueue(() => removeFromListRemote(id, f.id));
      }
    }
    base.current.lists = lists;
  }, [lists, ready, enqueue]);

  useEffect(() => {
    if (!ready || syncSuspended()) return;
    const now = JSON.stringify(profileOf(prefs));
    if (now === base.current.profile) return;
    base.current.profile = now;
    enqueue(() => pushProfile(profileOf(prefs)));
  }, [prefs, ready, enqueue]);

  return <Status value={signedIn ? (ready ? "ready" : "loading") : "off"}>{children}</Status>;
}
