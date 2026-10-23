import { describe, expect, it } from "vitest";
import { HttpError } from "../src/http.ts";
import { apply, isEmpty, none, type State } from "../src/user/title-rules.ts";

const s = (o: Partial<State> = {}): State => ({ ...none(), ...o });

describe("title rules", () => {
  it("absent fields stay as they are", () => {
    expect(apply(s({ saved: true }), { remind: true })).toEqual(s({ saved: true, remind: true }));
  });

  it("a verdict means watched, and the extremes count as loved or passed", () => {
    expect(apply(none(), { verdict: 3 })).toEqual(s({ watched: true, verdict: 3, rating: "love" }));
    expect(apply(none(), { verdict: 0 })).toEqual(s({ watched: true, verdict: 0, rating: "pass" }));
    expect(apply(s({ watched: true, verdict: 3, rating: "love" }), { verdict: 2 })).toEqual(s({ watched: true, verdict: 2 }));
  });

  it("an explicit rating wins and resending the same verdict keeps the rating", () => {
    expect(apply(none(), { verdict: 2, rating: "love" })).toEqual(s({ watched: true, verdict: 2, rating: "love" }));
    // the web app sends the whole state each time: same verdict, rating set by the heart
    const loved = s({ watched: true, verdict: 2, rating: "love" });
    expect(apply(loved, { saved: false, watched: true, verdict: 2, rating: "love", remind: false })).toEqual(loved);
    expect(apply(loved, { verdict: 2 })).toEqual(loved);
  });

  it("unwatching clears the verdict but keeps the rating", () => {
    expect(apply(s({ watched: true, verdict: 2, rating: "love" }), { watched: false })).toEqual(s({ rating: "love" }));
  });

  it("ratings and verdicts can be cleared with null", () => {
    expect(apply(s({ watched: true, verdict: 2, rating: "love" }), { rating: null }).rating).toBeNull();
    expect(apply(s({ watched: true, verdict: 2 }), { verdict: null }).verdict).toBeNull();
  });

  it("a state with nothing set is empty", () => {
    expect(isEmpty(apply(s({ saved: true }), { saved: false }))).toBe(true);
    expect(isEmpty(none())).toBe(true);
  });

  it("bad input is rejected", () => {
    for (const bad of [{ verdict: 4 }, { verdict: 1.5 }, { rating: "meh" }, { saved: "yes" }]) expect(() => apply(none(), bad)).toThrow(HttpError);
    expect(() => apply(none(), { admin: true })).toThrow(/Unknown field/);
  });
});
