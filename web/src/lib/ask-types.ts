import type { Film, MoodKey } from "./types";

export type Criteria = {
  moods: MoodKey[];
  exclude: MoodKey[];
  maxRuntime?: number;
  yearMin?: number;
  yearMax?: number;
  language?: "silent" | "english" | "hindi";
};

export type AskResult = { film: Film; reason: string; moods: MoodKey[] };
export type AskResponse = { criteria: Criteria; reply: string; results: AskResult[] };

export const emptyCriteria: Criteria = { moods: [], exclude: [] };
