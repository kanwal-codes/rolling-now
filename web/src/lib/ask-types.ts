import type { Film, MoodKey } from "./types";
import type { Criteria as Legacy } from "./ask";

// What the chat api understands. Mirrors api/src/chat/criteria.ts.
export type Criteria = {
  intentType: string;
  languages: string[];
  genresInclude: string[];
  genresExclude: string[];
  runtimeMin: number | null;
  runtimeMax: number | null;
  yearMin: number | null;
  yearMax: number | null;
  certificationMax: string | null;
  people: string[];
  peopleExclude?: string[];
  moods: string[];
  energyMax: number | null;
  emotionalIntensityMax: number | null;
  romanceLevelMin: number | null;
  humor: string[];
  suspenseMax: number | null;
  ending: string | null;
  context: string | null;
  vibeText: string | null;
  avoidText: string | null;
  similarToTitle: string | null;
  novelty: string;
  clarification: string | null;
};

export type AskResult = { film: Film; reasons: string[]; explanation: string; moods: string[]; streamingOn?: string[]; mine?: boolean };
export type AskResponse = { criteria: Criteria; reply: string; results: AskResult[]; clarification: string | null; notes: string[] };
export type AskError = { error: string };

export const emptyCriteria: Criteria = {
  intentType: "search",
  languages: [],
  genresInclude: [],
  genresExclude: [],
  runtimeMin: null,
  runtimeMax: null,
  yearMin: null,
  yearMax: null,
  certificationMax: null,
  people: [],
  moods: [],
  energyMax: null,
  emotionalIntensityMax: null,
  romanceLevelMin: null,
  humor: [],
  suspenseMax: null,
  ending: null,
  context: null,
  vibeText: null,
  avoidText: null,
  similarToTitle: null,
  novelty: "low",
  clarification: null,
};

// The six UI moods the library and film pages use, from the api's 14 tag moods.
const UI: Record<MoodKey, string[]> = {
  cozy: ["relaxing", "heartwarming", "whimsical", "nostalgic"],
  lively: ["uplifting", "funny", "adrenaline"],
  romantic: ["romantic"],
  thoughtful: ["thought-provoking", "inspiring", "melancholic"],
  tense: ["tense", "adrenaline", "dark"],
  eerie: ["eerie", "dark"],
};
export const uiMoods = (tags: string[]): MoodKey[] => (Object.keys(UI) as MoodKey[]).filter((k) => UI[k].some((t) => tags.includes(t)));

// Offline fallback only: translate between the keyword engine's criteria and the api's.
const toTag: Record<MoodKey, string> = { cozy: "relaxing", lively: "funny", romantic: "romantic", thoughtful: "thought-provoking", tense: "tense", eerie: "eerie" };
export const fromLegacy = (l: Legacy): Criteria => ({
  ...emptyCriteria,
  moods: l.moods.map((m) => toTag[m]),
  avoidText: l.exclude.length ? l.exclude.join(", ") : null,
  runtimeMax: l.maxRuntime ?? null,
  yearMin: l.yearMin ?? null,
  yearMax: l.yearMax ?? null,
  languages: l.language === "hindi" ? ["hi"] : l.language === "english" ? ["en"] : [],
});
export const toLegacy = (c: Criteria): Legacy => ({
  moods: uiMoods(c.moods),
  exclude: [],
  maxRuntime: c.runtimeMax ?? undefined,
  yearMin: c.yearMin ?? undefined,
  yearMax: c.yearMax ?? undefined,
  language: c.languages[0] === "hi" ? "hindi" : c.languages[0] === "en" ? "english" : undefined,
});
