import { describe, expect, it } from "vitest";
import { K, featureScore, learn, reasons, top, unlocked, type MovieFeatures, type Signal } from "../src/personalize/taste.ts";

const film = (id: number, lang: string, genres: string[], moods: string[], ...emb: number[]): MovieFeatures => ({
  id, language: lang, genres, moods, moodConfidence: 0.8, decade: 2010, runtime: 100, directors: [`Dir ${id}`], voteAverage: 7.5, voteCount: 1000, embedding: emb.length ? emb : null,
});
const many = (n: number, weight: number, ageDays: number, genres: string[], lang: string): Signal[] => Array.from({ length: n }, (_, i) => ({ film: film(i, lang, genres, ["funny"]), weight, ageDays }));
const feat = (t: ReturnType<typeof learn>, key: string) => t.features.get(key) ?? { affinity: 0.5, confidence: 0 };

describe("taste model", () => {
  it("one click barely moves anything but twenty positives move a lot", () => {
    const one = feat(learn(many(1, 1, 0, ["Comedy"], "en")), "genres:Comedy");
    expect(one.affinity).toBeLessThan(0.6);
    expect(one.confidence).toBeLessThan(0.25);
    const twenty = feat(learn(many(20, 1, 0, ["Comedy"], "en")), "genres:Comedy");
    expect(twenty.affinity).toBeGreaterThan(0.85);
    expect(twenty.confidence).toBeGreaterThan(0.75);
  });

  it("unknown features are neutral with no confidence", () => {
    expect(feat(learn(many(3, 1, 0, ["Comedy"], "en")), "genres:Horror")).toEqual({ affinity: 0.5, confidence: 0 });
  });

  it("dislikes count half as much towards features", () => {
    const liked = feat(learn(many(10, 1, 0, ["Horror"], "en")), "genres:Horror");
    const disliked = feat(learn(many(10, -1, 0, ["Horror"], "en")), "genres:Horror");
    expect(disliked.affinity).toBeLessThan(0.5);
    expect(0.5 - disliked.affinity).toBeLessThan(liked.affinity - 0.5); // same shrinkage, half the signal
    expect(disliked.confidence).toBeCloseTo((10 * 0.5) / (10 * 0.5 + K), 9);
  });

  it("old signals count less than recent ones", () => {
    const recent = feat(learn(many(10, 1, 0, ["Drama"], "en")), "genres:Drama");
    const old = feat(learn(many(10, 1, 730, ["Drama"], "en")), "genres:Drama"); // two half-lives
    expect(old.confidence).toBeLessThan(recent.confidence);
    expect(old.affinity).toBeLessThan(recent.affinity);
  });

  it("personalised sections unlock at five positive signals", () => {
    expect(unlocked(learn(many(4, 1, 0, ["Comedy"], "en")))).toBe(false);
    expect(unlocked(learn(many(5, 0.3, 0, ["Comedy"], "en")))).toBe(true);
    expect(unlocked(learn([...many(4, 1, 0, ["Comedy"], "en"), ...many(6, -0.8, 0, ["Horror"], "en")]))).toBe(false); // dislikes are not positive signals
  });

  it("the taste vector is the weighted mean of liked films", () => {
    const signals: Signal[] = [
      { film: film(1, "en", ["Comedy"], [], 1, 0), weight: 1, ageDays: 1 },
      { film: film(2, "en", ["Comedy"], [], 0, 1), weight: 1, ageDays: 2 },
      { film: film(3, "en", ["Horror"], [], -1, -1), weight: -1, ageDays: 0 },
    ];
    expect(learn(signals).vector).toEqual([0.5, 0.5]); // the disliked film does not pull the vector
    expect(learn([{ film: film(3, "en", [], [], 1, 1), weight: -1, ageDays: 0 }]).vector).toBeNull();
  });

  it("a film with liked features scores higher than one with disliked features", () => {
    const t = learn([...many(12, 1, 0, ["Comedy"], "hi"), ...many(12, -1, 0, ["Horror"], "en")]);
    const liked = featureScore(t, film(100, "hi", ["Comedy"], ["funny"]));
    const disliked = featureScore(t, film(101, "en", ["Horror"], []));
    const unknown = featureScore(t, film(102, "fr", ["Western"], []));
    expect(liked).toBeGreaterThan(unknown);
    expect(unknown).toBeGreaterThan(disliked);
    expect(reasons(t, film(100, "hi", ["Comedy"], ["funny"]), 3)).toEqual(expect.arrayContaining(["genres:Comedy", "languages:hi"]));
    expect(reasons(t, film(101, "en", ["Horror"], []), 3)).not.toEqual(expect.arrayContaining(["genres:Horror"]));
  });

  it("top returns only features we are fairly sure about", () => {
    const t = learn(many(15, 1, 0, ["Comedy"], "hi"));
    expect(top(t, "genres", 3)).toEqual(["Comedy"]);
    expect(top(t, "languages", 3)).toEqual(["hi"]);
    expect(top(learn(many(1, 1, 0, ["Comedy"], "hi")), "genres", 3)).toEqual([]);
  });
});
