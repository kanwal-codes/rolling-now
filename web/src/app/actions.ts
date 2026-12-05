"use server";

import { getFilmDetail } from "@/lib/detail";

export async function loadFilm(id: string) {
  return getFilmDetail(id);
}

import { parse, run, emptyLegacy, isBlank, isGreeting } from "@/lib/ask";
import { apiPost } from "@/lib/api";
import { crisisReply, inDistress } from "@/lib/distress";
import { headers } from "next/headers";
import { visitorHeaders } from "@/lib/session";
import { emptyCriteria, fromLegacy, toLegacy, type AskError, type AskResponse, type Criteria } from "@/lib/ask-types";

const friendly = (status: number, message: string) =>
  status === 429 ? message || "Chat is busy right now. Try again later." : status === 400 ? "That message could not be used. Try rephrasing it." : "Chat is not available right now.";

/** Offline answer from the keyword engine, shaped like the api's. Used when the api or Claude is not available. */
async function offline(message: string | null, prev: Criteria | null): Promise<AskResponse> {
  const legacy = message === null ? toLegacy(prev ?? fromLegacy(emptyLegacy)) : parse(message, prev ? toLegacy(prev) : emptyLegacy);
  const res = await run(legacy);
  // Nothing to go on ("hi", "hmm"): ask, and show what is popular meanwhile instead of pretending the picks fit.
  const ask = message !== null && isBlank(message, legacy) ? (isGreeting(message) ? "Hi! What are you in the mood for?" : "Tell me a feeling, a length or a language and I will narrow it down.") : null;
  return {
    criteria: fromLegacy(res.criteria),
    reply: ask ? `${ask} Meanwhile, here is what is popular.` : res.reply,
    clarification: ask,
    notes: [],
    results: res.results.map((r) => ({ film: r.film, reasons: r.facts, explanation: r.reason, moods: r.moods })),
  };
}

/** A message from the person. With the api up this is Claude plus the catalogue; otherwise the offline engine. */
export async function askMessage(message: string, prev: Criteria | null, excludeIds: string[]): Promise<AskResponse | AskError> {
  const res = await apiPost<AskResponse>("/api/chat", { message, criteria: prev, excludeIds: excludeIds.map(Number).filter(Number.isFinite) }, visitorHeaders(await headers()));
  if (res?.ok) return res.data;
  // Someone who may not be safe never gets films or an error in place of the crisis lines.
  if (inDistress(message)) return { criteria: prev ?? emptyCriteria, reply: crisisReply(message), results: [], clarification: null, notes: [] };
  if (res && !res.ok && res.status !== 503) return { error: friendly(res.status, res.message) };
  return offline(message, prev);
}

/** Re-run with edited criteria (a chip removed), no language model involved. */
export async function askCriteria(criteria: Criteria, excludeIds: string[]): Promise<AskResponse | AskError> {
  const res = await apiPost<AskResponse>("/api/chat/search", { criteria, excludeIds: excludeIds.map(Number).filter(Number.isFinite) }, visitorHeaders(await headers()));
  if (res?.ok) return res.data;
  if (res && !res.ok && res.status !== 503) return { error: friendly(res.status, res.message) };
  return offline(null, criteria);
}

import { getProviders } from "@/lib/providers";

export async function loadProviders(region: string) {
  return getProviders(region);
}

import { getNew } from "@/lib/upcoming";

export async function loadNew(region: string, providers: number[], popular?: boolean) {
  return getNew(region, providers, popular === true);
}

import { api } from "@/lib/api";
import type { Preferences } from "@/lib/preferences";
import type { Feed } from "@/lib/sync-types";

export type PersonHit = { id: number; name: string; known: string | null; photo: string | null };

/** Actors and directors matching what was typed, for picking favourites. */
export async function searchPeople(q: string): Promise<PersonHit[]> {
  if (q.trim().length < 2) return [];
  return (await api<PersonHit[]>(`/api/people/search?q=${encodeURIComponent(q.trim())}`)) ?? [];
}

/** The genres and countries the preferences screen offers. Falls back to the genres alone when the api is down. */
export async function loadPreferenceOptions(): Promise<{ genres: string[]; countries: { name: string; films: number }[] }> {
  return (await api<{ genres: string[]; countries: { name: string; films: number }[] }>("/api/preferences/options")) ?? { genres: [], countries: [] };
}

/** Home rows built from what a visitor told us they like (kept in their browser), or null when there is nothing to build from. */
export async function loadVisitorFeed(preferences: Preferences, languages: string[], seen: number[]): Promise<Feed | null> {
  const res = await apiPost<Feed>("/api/feed", { preferences, languages, seen });
  return res?.ok ? res.data : null;
}
