import { badRequest } from "../http.ts";

/** What a person has done with one title, and the rules that keep it consistent. Pure, so it is easy to test. */
export interface State {
  saved: boolean;
  watched: boolean;
  verdict: number | null;
  rating: "love" | "pass" | null;
  remind: boolean;
}

export const none = (): State => ({ saved: false, watched: false, verdict: null, rating: null, remind: false });

/** A title with nothing set is not stored at all. */
export const isEmpty = (s: State) => !s.saved && !s.watched && s.verdict == null && s.rating == null && !s.remind;

const FIELDS = ["saved", "watched", "verdict", "rating", "remind"];

/**
 * Applies a partial update: fields that are absent stay as they are; verdict and rating may be set to null to clear them.
 * A verdict means the film was watched; un-watching clears the verdict; a new Unforgettable counts as loved and a new Not for me as a pass, unless the update names a rating itself.
 */
export function apply(cur: State, patch: Record<string, unknown>): State {
  for (const key of Object.keys(patch)) if (!FIELDS.includes(key)) throw badRequest(`Unknown field: ${key}`);
  const has = (k: string) => Object.hasOwn(patch, k);
  const saved = has("saved") ? bool(patch.saved, "saved") : cur.saved;
  let watched = has("watched") ? bool(patch.watched, "watched") : cur.watched;
  const remind = has("remind") ? bool(patch.remind, "remind") : cur.remind;
  let verdict = cur.verdict;
  let rating = cur.rating;
  if (has("rating")) rating = ratingOf(patch.rating);
  if (has("verdict")) {
    const next = verdictOf(patch.verdict);
    if (next != null) {
      watched = true;
      // A new verdict sets the matching rating, unless the same update names a rating. Re-sending the same verdict changes nothing.
      if (next !== verdict && !has("rating")) rating = next === 3 ? "love" : next === 0 ? "pass" : null;
    }
    verdict = next;
  }
  if (!watched) verdict = null;
  return { saved, watched, verdict, rating, remind };
}

function bool(v: unknown, name: string): boolean {
  if (typeof v === "boolean") return v;
  throw badRequest(`${name} must be true or false`);
}

function verdictOf(v: unknown): number | null {
  if (v == null) return null;
  if (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 3) return v;
  throw badRequest("verdict must be 0 to 3 or null");
}

function ratingOf(v: unknown): "love" | "pass" | null {
  if (v == null) return null;
  if (v === "love" || v === "pass") return v;
  throw badRequest("rating must be love, pass or null");
}
