import { describe, expect, it } from "vitest";
import { DEFAULT_RANKING } from "../src/config.ts";
import { emptyCriteria, type Criteria } from "../src/chat/criteria.ts";
import { Ranker, reasons, type Candidate } from "../src/chat/ranker.ts";

const ranker = new Ranker(DEFAULT_RANKING);

const film = (id: number, title: string, genres: string[], moods: string[] | null, intensity: number | null, confidence: number, avg: number, votes: number, similarity: number | null, embedding: number[] | null): Candidate => ({
  id, title, year: 2020, runtime: 100, language: "en", genres, moods, energy: 2, intensity, romance: 1, humor: [], suspense: 1, ending: "unknown", contexts: ["friends"], confidence,
  voteAverage: avg, voteCount: votes, popularity: 10, similarity, embedding, summary: null, countries: [],
});
const withMoods = (...moods: string[]): Criteria => ({ ...emptyCriteria(), moods });
const ids = (r: { candidate: Candidate }[]) => r.map((s) => s.candidate.id);

describe("ranker", () => {
  it("matching moods outrank non-matching ones when moods are requested", () => {
    const cosy = film(1, "Cosy", ["Comedy"], ["relaxing", "heartwarming"], 1, 0.8, 7, 1000, null, null);
    const grim = film(2, "Grim", ["Drama"], ["dark", "tense"], 4, 0.8, 7, 1000, null, null);
    expect(ids(ranker.score([grim, cosy], withMoods("relaxing", "heartwarming"), 6.5))).toEqual([1, 2]);
  });

  it("an unknown tag is neutral, not a miss", () => {
    expect(ranker.tagMatch(film(1, "Untagged", ["Drama"], null, null, 0, 7, 1000, null, null), withMoods("relaxing"))).toBe(0.5);
  });

  it("low confidence tags are blended towards neutral", () => {
    const c = withMoods("relaxing");
    expect(ranker.tagMatch(film(1, "Sure", ["Comedy"], ["relaxing"], 1, 1, 7, 1000, null, null), c)).toBe(1);
    const unsure = ranker.tagMatch(film(2, "Unsure", ["Comedy"], ["relaxing"], 1, 0.2, 7, 1000, null, null), c);
    expect(unsure).toBeGreaterThan(0.5);
    expect(unsure).toBeLessThan(0.7);
  });

  it("the quality term is Bayesian so few votes cannot beat many votes", () => {
    const thin = film(1, "Thin", [], [], null, 0.5, 9, 40, null, null);
    const solid = film(2, "Solid", [], [], null, 0.5, 8, 40000, null, null);
    expect(ranker.bayes(thin, 6.5)).toBeLessThan(ranker.bayes(solid, 6.5));
  });

  it("semantic similarity drives the order when only a feeling is given", () => {
    const near = film(1, "Near", [], [], null, 0.5, 6, 500, 0.9, null);
    const far = film(2, "Far", [], [], null, 0.5, 8, 500, 0.4, null);
    expect(ids(ranker.score([far, near], { ...emptyCriteria(), vibeText: "a gentle evening" }, 6.5))).toEqual([1, 2]);
  });

  it("with nothing else to go on the rank falls back to quality", () => {
    const better = film(1, "Better", [], [], null, 0.5, 8.5, 20000, null, null);
    const worse = film(2, "Worse", [], [], null, 0.5, 6, 20000, null, null);
    expect(ids(ranker.score([worse, better], emptyCriteria(), 6.5))).toEqual([1, 2]);
  });

  it("diversify caps per genre and per franchise", () => {
    const list: Candidate[] = [];
    for (let i = 1; i <= 5; i++) list.push(film(i, `Space Saga ${i}: Part`, ["Science Fiction"], [], null, 0.5, 8, 5000, null, null));
    for (let i = 6; i <= 12; i++) list.push(film(i, `Drama ${i}`, ["Drama"], [], null, 0.5, 7, 5000, null, null));
    const picked = ranker.diversify(ranker.score(list, emptyCriteria(), 6.5), 8);
    expect(picked.filter((s) => s.candidate.title.startsWith("Space Saga")).length).toBeLessThanOrEqual(2); // franchise cap
    expect(picked.filter((s) => s.candidate.genres[0] === "Drama").length).toBeLessThanOrEqual(4); // genre cap
  });

  it("MMR prefers a different film over a near duplicate", () => {
    // equal quality, so only the redundancy term separates the two
    const first = film(1, "A", ["Drama"], [], null, 0.5, 7.5, 5000, null, [1, 0]);
    const nearDup = film(2, "B", ["Comedy"], [], null, 0.5, 7.5, 5000, null, [0.99, 0.01]);
    const different = film(3, "C", ["Horror"], [], null, 0.5, 7.5, 5000, null, [0, 1]);
    expect(ids(ranker.diversify(ranker.score([first, nearDup, different], emptyCriteria(), 6.5), 2))).toEqual([1, 3]);
  });

  it("reasons are facts drawn from the criteria and the film", () => {
    const x: Candidate = { ...film(1, "T", ["Romance"], ["romantic", "funny"], 2, 0.8, 7.9, 3000, null, null), year: 1999, runtime: 95, language: "hi", energy: 2, romance: 3, suspense: 0, ending: "happy", contexts: ["date_night"] };
    const c: Criteria = { ...emptyCriteria(), languages: ["hi"], genresInclude: ["Romance"], runtimeMax: 120, moods: ["romantic"], emotionalIntensityMax: 2, context: "date_night" };
    const r = reasons(x, c);
    expect(r).toEqual(expect.arrayContaining(["language: Hindi", "95 min, under 120", "genre: Romance", "mood: romantic", "suits: date night"]));
    expect(r.some((s) => s.startsWith("well rated"))).toBe(true);
  });
});
