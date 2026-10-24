import type { Film } from "./types";
import type { Preferences } from "./preferences";

// What /api/me returns. Mirrors api/src/user/service.ts.
export type ServerProfile = { displayName: string | null; region: string; languages: string[]; onboarded: boolean; settings: Record<string, unknown>; services: number[]; preferences?: Partial<Preferences> };
export type ServerItem = {
  film: Film;
  saved: boolean;
  watched: boolean;
  verdict: number | null;
  rating: "love" | "pass" | null;
  remind: boolean;
  moods: string[];
  directors: string[];
  at: number;
  watchedAt: number | null;
};
export type ServerList = { id: string; name: string; films: Film[]; at: number; shareToken: string | null };
export type ServerLibrary = { items: ServerItem[]; lists: ServerList[] };

export type TitleState = { saved: boolean; watched: boolean; verdict: number | null; rating: "love" | "pass" | null; remind: boolean };

/** What this browser has, sent once on first sign-in so nothing is lost. */
export type LocalSnapshot = {
  library: Record<string, Partial<TitleState>>;
  lists: { name: string; filmIds: string[] }[];
  settings: { displayName?: string; region?: string; services?: number[]; onboarded?: boolean; languages?: string[]; preferences?: Preferences };
};

/** core: Made for you, steady between visits. explore: reshuffles every visit. editorial: what is popular (the catalogue shows those). */
export type FeedSection = { id: string; title: string; reason: string; films: Film[]; kind?: "core" | "explore" | "editorial" };
export type Feed = { personalised: boolean; sections: FeedSection[] };
