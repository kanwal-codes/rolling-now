/** Pure taste learning (SPEC 6). No database, so it is easy to test. */

export interface MovieFeatures {
  id: number;
  language: string;
  genres: string[];
  moods: string[];
  moodConfidence: number;
  decade: number;
  runtime: number | null;
  /** Directors and the top-billed cast: the people a person can come to love. */
  people: string[];
  voteAverage: number;
  voteCount: number;
  embedding: number[] | null;
}

/** Feature keys as "namespace:value", the same keys the taste profile is stored under. */
export function featureKeys(f: MovieFeatures): string[] {
  const out = [`languages:${f.language}`];
  f.genres.forEach((g) => out.push(`genres:${g}`));
  f.moods.forEach((m) => out.push(`moods:${m}`));
  if (f.decade > 0) out.push(`decades:${f.decade}s`);
  f.people.forEach((d) => out.push(`people:${d}`));
  return out;
}

/** Affinity in [0,1] (0.5 is neutral) and confidence in [0,1]. A single click barely moves anything; twenty positive comedies move comedy a lot. */
export interface Feature {
  affinity: number;
  confidence: number;
}

export interface Taste {
  features: Map<string, Feature>;
  vector: number[] | null;
  positive: number;
  observed: number;
  runtimeMedian: number | null;
}

/** Personalised sections unlock after this many positive signals (SPEC 6.5). */
export const UNLOCK = 5;
export const unlocked = (t: Taste) => t.positive >= UNLOCK;

export const feature = (t: Taste, key: string): Feature => t.features.get(key) ?? { affinity: 0.5, confidence: 0 };

const score = (f: Feature) => (f.affinity - 0.5) * f.confidence;

/** The strongest liked features in a namespace, e.g. top(t, "genres", 3). Only features we are fairly sure about count. */
export function top(t: Taste, namespace: string, n: number): string[] {
  return [...t.features.entries()]
    .filter(([k, f]) => k.startsWith(namespace + ":") && f.affinity > 0.55 && f.confidence >= 0.3)
    .sort((a, b) => score(b[1]) - score(a[1]))
    .slice(0, n)
    .map(([k]) => k.slice(namespace.length + 1));
}

export const K = 5;
export const DISLIKE_FEATURE_FACTOR = 0.5;
export const HALF_LIFE_DAYS = 365;
const VECTOR_FILMS = 50;

/** One film the person has reacted to. weight is the sum of their reactions (love +1, worth it +0.6, saved +0.3, not for me -0.8). */
export interface Signal {
  film: MovieFeatures;
  weight: number;
  ageDays: number;
}

/**
 * Each signal is a film with a weight and an age; features of the film accumulate that weight with exponential decay.
 * affinity = 0.5 + 0.5 * S / (A + k) where S is the signed sum and A the sum of absolute weights, so k pseudo-observations pull towards neutral.
 * confidence = A / (A + k). Dislikes count half as much towards features (they are mainly film-specific exclusions, 6.3).
 */
export function learn(signals: Signal[]): Taste {
  const sum = new Map<string, number>();
  const abs = new Map<string, number>();
  let positive = 0;
  let observed = 0;
  const runtimes: number[] = [];
  for (const s of signals) {
    if (s.weight === 0) continue;
    observed++;
    if (s.weight > 0) {
      positive++;
      if (s.film.runtime != null) runtimes.push(s.film.runtime);
    }
    const decay = Math.pow(0.5, s.ageDays / HALF_LIFE_DAYS);
    const w = s.weight * (s.weight < 0 ? DISLIKE_FEATURE_FACTOR : 1) * decay;
    for (const key of featureKeys(s.film)) {
      // a mood tag is only as sure as the model that wrote it
      const scaled = key.startsWith("moods:") ? w * Math.max(0.3, s.film.moodConfidence) : w;
      sum.set(key, (sum.get(key) ?? 0) + scaled);
      abs.set(key, (abs.get(key) ?? 0) + Math.abs(scaled));
    }
  }
  const features = new Map<string, Feature>();
  for (const [key, s] of sum) {
    const a = abs.get(key)!;
    features.set(key, { affinity: 0.5 + (0.5 * s) / (a + K), confidence: a / (a + K) });
  }
  runtimes.sort((a, b) => a - b);
  return { features, vector: tasteVector(signals), positive, observed, runtimeMedian: runtimes.length ? runtimes[Math.floor(runtimes.length / 2)] : null };
}

/** Weighted mean embedding of the most recent positively weighted films. */
export function tasteVector(signals: Signal[]): number[] | null {
  const liked = signals
    .filter((s) => s.weight > 0 && s.film.embedding)
    .sort((a, b) => a.ageDays - b.ageDays)
    .slice(0, VECTOR_FILMS);
  if (!liked.length) return null;
  const out: number[] = new Array(liked[0].film.embedding!.length).fill(0);
  let total = 0;
  for (const s of liked) {
    for (let i = 0; i < out.length; i++) out[i] += s.weight * s.film.embedding![i];
    total += s.weight;
  }
  return out.map((x) => x / total);
}

/**
 * How much this person is likely to like a film, in [0,1]: the mean over the film's features of 0.5 + confidence * (affinity - 0.5), so features we know
 * nothing about count as neutral.
 */
export function featureScore(t: Taste, f: MovieFeatures): number {
  const keys = featureKeys(f);
  let sum = 0;
  for (const k of keys) {
    const x = feature(t, k);
    sum += 0.5 + x.confidence * (x.affinity - 0.5);
  }
  return keys.length ? sum / keys.length : 0.5;
}

/** The liked features that account for a film's score, for the "why am I seeing this" line. */
export function reasons(t: Taste, f: MovieFeatures, max: number): string[] {
  return featureKeys(f)
    .map((k) => [k, feature(t, k).confidence * (feature(t, k).affinity - 0.5)] as const)
    .filter(([, lift]) => lift > 0.05)
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([k]) => k);
}
