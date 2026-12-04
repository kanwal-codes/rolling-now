"use server";

import { userApi } from "@/lib/user-api";
import type { Feed, LocalSnapshot, ServerLibrary, ServerList, ServerProfile, TitleState, Visibility } from "@/lib/sync-types";

const isId = (s: string) => /^\d{1,9}$/.test(s);
const isUuid = (s: string) => /^[0-9a-f-]{36}$/i.test(s);

/** First sign-in (and every later one): merge what the browser has into the account, then return the account's data. Safe to repeat. */
export async function syncIn(local: LocalSnapshot): Promise<{ ok: true; profile: ServerProfile; library: ServerLibrary } | { ok: false; error: string }> {
  const imported = await userApi("POST", "/api/me/import", local);
  if (!imported.ok) return { ok: false, error: imported.message || `status ${imported.status}` };
  const [profile, library] = await Promise.all([userApi<ServerProfile>("GET", "/api/me"), userApi<ServerLibrary>("GET", "/api/me/library")]);
  if (!profile.ok || !library.ok) return { ok: false, error: "could not load your account" };
  return { ok: true, profile: profile.data, library: library.data };
}

/** Everything the account holds, for the download in Settings; null when it could not be fetched. */
export async function exportAccount(): Promise<Record<string, unknown> | null> {
  const res = await userApi<Record<string, unknown>>("GET", "/api/me/export");
  return res.ok ? res.data : null;
}

export async function pushTitle(filmId: string, state: TitleState): Promise<boolean> {
  if (!isId(filmId)) return false;
  return (await userApi("PUT", `/api/me/titles/movie/${filmId}`, state)).ok;
}

export async function pushProfile(patch: Record<string, unknown>): Promise<boolean> {
  return (await userApi("PATCH", "/api/me", patch)).ok;
}

export async function createListRemote(name: string, filmIds: string[], visibility: Visibility = "private"): Promise<ServerList | null> {
  const made = await userApi<ServerList>("POST", "/api/me/lists", { name, visibility });
  if (!made.ok) return null;
  for (const id of filmIds.filter(isId)) await userApi("PUT", `/api/me/lists/${made.data.id}/items/${id}`);
  return made.data;
}

export async function renameListRemote(id: string, name: string): Promise<boolean> {
  return isUuid(id) && (await userApi("PATCH", `/api/me/lists/${id}`, { name })).ok;
}

export async function setListVisibility(id: string, visibility: Visibility): Promise<boolean> {
  return isUuid(id) && (await userApi("PATCH", `/api/me/lists/${id}`, { visibility })).ok;
}

/** Turns the list's public link on and returns its token, or null when that failed. */
export async function shareListRemote(id: string): Promise<string | null> {
  if (!isUuid(id)) return null;
  const res = await userApi<{ token: string }>("PUT", `/api/me/lists/${id}/share`);
  return res.ok ? res.data.token : null;
}

export async function unshareListRemote(id: string): Promise<boolean> {
  return isUuid(id) && (await userApi("DELETE", `/api/me/lists/${id}/share`)).ok;
}

export async function deleteListRemote(id: string): Promise<boolean> {
  return isUuid(id) && (await userApi("DELETE", `/api/me/lists/${id}`)).ok;
}

export async function addToListRemote(listId: string, filmId: string): Promise<boolean> {
  return isUuid(listId) && isId(filmId) && (await userApi("PUT", `/api/me/lists/${listId}/items/${filmId}`)).ok;
}

export async function removeFromListRemote(listId: string, filmId: string): Promise<boolean> {
  return isUuid(listId) && isId(filmId) && (await userApi("DELETE", `/api/me/lists/${listId}/items/${filmId}`)).ok;
}

/** The personalised feed for the signed-in person, or null (not signed in, api down). */
export async function loadFeed(seed?: string): Promise<Feed | null> {
  const res = await userApi<Feed>("GET", `/api/me/feed${seed ? `?seed=${encodeURIComponent(seed)}` : ""}`);
  return res.ok ? res.data : null;
}

export type LearnedItem = { key: string; name: string; affinity: number; confidence: number };
export type Learned = {
  unlocked: boolean;
  positiveSignals: number;
  muted: string[];
  languages: LearnedItem[];
  genres: LearnedItem[];
  moods: LearnedItem[];
  decades: LearnedItem[];
  people: LearnedItem[];
};

/** What the taste model has picked up about the signed-in person, or null (not signed in, api down). */
export async function loadLearned(): Promise<Learned | null> {
  const res = await userApi<Learned>("GET", "/api/me/taste");
  return res.ok ? res.data : null;
}

/** Ignore (or use again) one thing the model learned, such as genres:Horror. */
export async function setLearnedMuted(key: string, muted: boolean): Promise<boolean> {
  if (!/^(languages|genres|moods|decades|people):[\s\S]{1,80}$/.test(key)) return false;
  return (await userApi(muted ? "PUT" : "DELETE", `/api/me/taste/muted?key=${encodeURIComponent(key)}`)).ok;
}
