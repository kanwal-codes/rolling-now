import type { RankingWeights } from "../config.ts";
import { cosine, minMax } from "../math.ts";
import { hasLikes, NONE, type Preferences } from "../personalize/preferences.ts";
import { featureScore, reasons as tasteReasons, type MovieFeatures, type Taste } from "../personalize/taste.ts";
import type { Criteria } from "./criteria.ts";

/** A film that passed the hard filters, with everything the ranker needs. Tag fields are null when the film is untagged or the model could not tell. */
export interface Candidate {
  id: number;
  title: string;
  year: number;
  runtime: number | null;
  language: string;
  genres: string[];
  moods: string[] | null;
  energy: number | null;
  intensity: number | null;
  romance: number | null;
  humor: string[] | null;
  suspense: number | null;
  ending: string | null;
  contexts: string[] | null;
  confidence: number;
  voteAverage: number;
  voteCount: number;
  popularity: number;
  similarity: number | null;
  embedding: number[] | null;
  summary: string | null;
  countries: string[];
}

/** Franchise key for the "max 2 per franchise" rule: the title before a colon, ignoring a trailing sequel number. */
export const franchise = (c: Candidate) => c.title.split(/[:\-–]/)[0].trim().toLowerCase().replace(/\s+(\d+|ii|iii|iv|v|vi)$/, "");

export const primaryGenre = (c: Candidate) => c.genres[0] ?? "";

export interface Scored {
  candidate: Candidate;
  score: number;
  reasons: string[];
}

/** Weight of the "things you told us you like" term. ponytail: a constant; make it configuration if it needs tuning per environment. */
const PREFERENCE_WEIGHT = 0.2;

/**
 * Pure ranking (SPEC 5.3): no database, no model. score = semantic, tag match, taste, quality and novelty, each in [0,1], weighted by
 * configuration. A term that does not apply to the request is left out and the remaining weights are renormalised, so a request with no feeling
 * in it is not diluted by a semantic term that has nothing to say.
 */
export class Ranker {
  private readonly w: RankingWeights;

  constructor(w: RankingWeights) {
    this.w = w;
  }

  /**
   * With a taste profile, the taste term (SPEC 5.3) is how well a film's genres, moods, language and era match what this person has liked.
   * likedPeopleFilms: which of the candidates feature a person the user said they like.
   */
  score(candidates: Candidate[], c: Criteria, catalogueMean: number, taste: Taste | null = null, prefs: Preferences = NONE, likedPeopleFilms: Set<number> = new Set()): Scored[] {
    if (!candidates.length) return [];
    const useSemantic = candidates.some((x) => x.similarity != null); // a feeling or a "like this film" query vector
    const semantic = useSemantic ? minMax(candidates.map((x) => x.similarity ?? 0)) : [];
    const quality = minMax(candidates.map((x) => this.bayes(x, catalogueMean)));
    const novelty = noveltyTerm(candidates, c);
    const useTags = tagWeights(c).total > 0;
    const useTaste = taste != null && taste.positive >= 2;
    const usePrefs = hasLikes(prefs);
    const tasteTerm = useTaste ? minMax(candidates.map((x) => featureScore(taste!, featuresOf(x)))) : [];

    const out: Scored[] = candidates.map((x, i) => {
      let sum = 0;
      let weight = 0;
      if (useSemantic) {
        sum += this.w.semantic * semantic[i];
        weight += this.w.semantic;
      }
      if (useTags) {
        sum += this.w.tagMatch * this.tagMatch(x, c);
        weight += this.w.tagMatch;
      }
      if (useTaste) {
        sum += this.w.taste * tasteTerm[i];
        weight += this.w.taste;
      }
      if (usePrefs) {
        sum += PREFERENCE_WEIGHT * preferenceFit(x, prefs, likedPeopleFilms);
        weight += PREFERENCE_WEIGHT;
      }
      sum += this.w.quality * quality[i];
      weight += this.w.quality;
      if (novelty) {
        sum += this.w.novelty * novelty[i];
        weight += this.w.novelty;
      }
      let why = reasons(x, c);
      if (usePrefs) {
        const told = [...prefs.likeGenres.filter((g) => x.genres.includes(g)), ...prefs.likeCountries.filter((k) => x.countries.includes(k))];
        if (likedPeopleFilms.has(x.id)) told.push("stars someone you like");
        if (told.length) why = [...why, `matches what you told us you like: ${told.join(", ")}`];
      }
      if (useTaste) {
        const liked = tasteReasons(taste!, featuresOf(x), 2).filter((k) => !k.startsWith("languages:") && !k.startsWith("decades:")).map((k) => k.slice(k.indexOf(":") + 1));
        if (liked.length) why = [...why, `fits your taste: ${liked.join(", ")}`];
      }
      return { candidate: x, score: weight === 0 ? 0 : sum / weight, reasons: why };
    });
    return out.sort((a, b) => b.score - a.score);
  }

  /** Bayesian average rating, so a 9.0 from 40 votes does not beat an 8.0 from 40,000. */
  bayes(x: Candidate, mean: number): number {
    const v = x.voteCount;
    const m = this.w.qualityPrior;
    return (v / (v + m)) * x.voteAverage + (m / (v + m)) * mean;
  }

  /**
   * How well a film's tags satisfy the requested soft attributes, in [0,1]. An unknown tag counts 0.5 (neutral, not a miss). Low-confidence tags are
   * blended towards neutral, so a thin Hindi film is not pushed below an unknown one.
   */
  tagMatch(x: Candidate, c: Criteria): number {
    const weights = tagWeights(c);
    let sum = 0;
    for (const [attr, weight] of Object.entries(weights.byAttr)) sum += weight * satisfied(x, c, attr);
    const raw = sum / weights.total;
    return x.confidence * raw + (1 - x.confidence) * 0.5;
  }

  /**
   * Picks the final list from the scored candidates: maximal marginal relevance on embeddings (lambda from config) so results are not near
   * duplicates, with at most N per primary genre and M per franchise.
   */
  diversify(ranked: Scored[], limit: number): Scored[] {
    const pool = ranked.slice(0, 60);
    const chosen: Scored[] = [];
    const perGenre = new Map<string, number>();
    const perFranchise = new Map<string, number>();
    while (chosen.length < limit && pool.length) {
      let best: Scored | null = null;
      let bestValue = -1e9;
      for (const s of pool) {
        const x = s.candidate;
        if ((perGenre.get(primaryGenre(x)) ?? 0) >= this.w.maxPerGenre || (perFranchise.get(franchise(x)) ?? 0) >= this.w.maxPerFranchise) continue;
        const redundancy = chosen.reduce((m, o) => Math.max(m, cosine(x.embedding, o.candidate.embedding)), 0);
        const value = this.w.mmrLambda * s.score - (1 - this.w.mmrLambda) * redundancy;
        if (value > bestValue) {
          bestValue = value;
          best = s;
        }
      }
      if (!best) break; // everything left is capped; return fewer rather than break the caps
      chosen.push(best);
      pool.splice(pool.indexOf(best), 1);
      perGenre.set(primaryGenre(best.candidate), (perGenre.get(primaryGenre(best.candidate)) ?? 0) + 1);
      perFranchise.set(franchise(best.candidate), (perFranchise.get(franchise(best.candidate)) ?? 0) + 1);
    }
    return chosen;
  }
}

/** In [0,1]: how much of what the person said they like this film has (a liked person counts most, then a liked genre, then a liked country). */
function preferenceFit(x: Candidate, p: Preferences, likedPeopleFilms: Set<number>): number {
  let sum = 0;
  let total = 0;
  if (p.likePeople.length) {
    total += 1;
    if (likedPeopleFilms.has(x.id)) sum += 1;
  }
  if (p.likeGenres.length) {
    total += 0.6;
    if (p.likeGenres.some((g) => x.genres.includes(g))) sum += 0.6;
  }
  if (p.likeCountries.length) {
    total += 0.3;
    if (p.likeCountries.some((k) => x.countries.includes(k))) sum += 0.3;
  }
  return total === 0 ? 0 : sum / total;
}

const featuresOf = (x: Candidate): MovieFeatures => ({
  id: x.id,
  language: x.language,
  genres: x.genres,
  moods: x.moods ?? [],
  moodConfidence: x.confidence,
  decade: Math.trunc(x.year / 10) * 10,
  runtime: x.runtime,
  directors: [],
  voteAverage: x.voteAverage,
  voteCount: x.voteCount,
  embedding: null,
});

function tagWeights(c: Criteria): { byAttr: Record<string, number>; total: number } {
  const m: Record<string, number> = {};
  if (c.moods.length) m.moods = 3;
  if (c.energyMax != null) m.energy = 1;
  if (c.emotionalIntensityMax != null) m.intensity = 1.5;
  if (c.romanceLevelMin != null) m.romance = 1;
  if (c.humor.length) m.humor = 1;
  if (c.suspenseMax != null) m.suspense = 1;
  if (c.ending != null) m.ending = 1;
  if (c.context != null) m.context = 1;
  return { byAttr: m, total: Object.values(m).reduce((a, b) => a + b, 0) };
}

function satisfied(x: Candidate, c: Criteria, attr: string): number {
  switch (attr) {
    case "moods": return x.moods == null || !x.moods.length ? 0.5 : c.moods.filter((m) => x.moods!.includes(m)).length / c.moods.length;
    case "energy": return x.energy == null ? 0.5 : x.energy <= c.energyMax! ? 1 : 0;
    case "intensity": return x.intensity == null ? 0.5 : x.intensity <= c.emotionalIntensityMax! ? 1 : Math.max(0, 1 - 0.34 * (x.intensity - c.emotionalIntensityMax!));
    case "romance": return x.romance == null ? 0.5 : x.romance >= c.romanceLevelMin! ? 1 : 0;
    case "humor": return x.humor == null ? 0.5 : x.humor.some((h) => c.humor.includes(h)) ? 1 : 0;
    case "suspense": return x.suspense == null ? 0.5 : x.suspense <= c.suspenseMax! ? 1 : 0;
    case "ending": return x.ending == null || x.ending === "unknown" ? 0.5 : x.ending === c.ending ? 1 : 0;
    case "context": return x.contexts == null || !x.contexts.length ? 0.5 : x.contexts.includes(c.context!) ? 1 : 0;
    default: return 0.5;
  }
}

/** novelty=high rewards films below the median popularity; otherwise the term does not apply. */
function noveltyTerm(cs: Candidate[], c: Criteria): number[] | null {
  if (c.novelty !== "high") return null;
  const pop = cs.map((x) => x.popularity).sort((a, b) => a - b);
  return cs.map((x) => {
    // Java's binarySearch: the index of a match, or a negative insertion point (which the original clamps to 0)
    let rank = -1;
    let lo = 0, hi = pop.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      if (pop[mid] < x.popularity) lo = mid + 1;
      else if (pop[mid] > x.popularity) hi = mid - 1;
      else { rank = mid; break; }
    }
    return 1 - Math.max(0, rank) / Math.max(1, pop.length - 1);
  });
}

/** Facts, not prose. The explanation step is only allowed to use these. */
export function reasons(x: Candidate, c: Criteria): string[] {
  const r: string[] = [];
  if (c.languages.length === 1) r.push("language: " + (x.language === "hi" ? "Hindi" : "English"));
  if (c.runtimeMax != null && x.runtime != null) r.push(`${x.runtime} min, under ${c.runtimeMax}`);
  if (c.runtimeMin != null && x.runtime != null) r.push(`${x.runtime} min, over ${c.runtimeMin}`);
  if (c.yearMin != null || c.yearMax != null) r.push(`released ${x.year}`);
  for (const g of c.genresInclude) if (x.genres.includes(g)) r.push(`genre: ${g}`);
  if (x.moods) for (const m of c.moods) if (x.moods.includes(m)) r.push(`mood: ${m}`);
  if (c.emotionalIntensityMax != null && x.intensity != null && x.intensity <= c.emotionalIntensityMax) r.push(`emotional intensity ${x.intensity} of 5`);
  if (c.energyMax != null && x.energy != null && x.energy <= c.energyMax) r.push(`energy ${x.energy} of 3`);
  if (c.romanceLevelMin != null && x.romance != null && x.romance >= c.romanceLevelMin) r.push(`romance level ${x.romance} of 3`);
  if (c.context != null && x.contexts && x.contexts.includes(c.context)) r.push(`suits: ${c.context.replace(/_/g, " ")}`);
  if (c.ending != null && c.ending === x.ending) r.push(`ending: ${x.ending}`);
  if (x.voteCount >= 1000 && x.voteAverage >= 7.5) r.push(`well rated: ${javaDouble(x.voteAverage)} from ${x.voteCount} votes`);
  return r;
}

/** Java prints a whole double as "8.0"; JS prints "8". The reasons feed the model and the cards, so keep the familiar form. */
const javaDouble = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n));

