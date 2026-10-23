/** What a person tells us outright, as opposed to taste we learn. Mirrors api/.../personalize/Preferences.java. */
export type Preferences = {
  avoidGenres: string[];
  likeGenres: string[];
  yearMin: number | null; // skip films released before this year
  likeCountries: string[];
  likePeople: { id: number; name: string }[];
  certificationMax: string | null;
  runtimeMax: number | null;
  onlyMyServices: boolean;
};

export const noPreferences: Preferences = { avoidGenres: [], likeGenres: [], yearMin: null, likeCountries: [], likePeople: [], certificationMax: null, runtimeMax: null, onlyMyServices: false };

/** Fills anything missing, so older saved data and partial answers from the api are safe to use. */
export const withDefaults = (p?: Partial<Preferences> | null): Preferences => ({ ...noPreferences, ...(p ?? {}) });

export const hasPreferences = (p: Preferences) =>
  p.avoidGenres.length > 0 || p.likeGenres.length > 0 || p.yearMin !== null || p.likeCountries.length > 0 || p.likePeople.length > 0 || p.certificationMax !== null || p.runtimeMax !== null || p.onlyMyServices;

/** True when something is set that should shape picks before any film has been rated. */
export const hasLikes = (p: Preferences) => p.likeGenres.length > 0 || p.likeCountries.length > 0 || p.likePeople.length > 0;

export const ERAS: { label: string; value: number | null }[] = [
  { label: "Any era", value: null },
  { label: "Since 1970", value: 1970 },
  { label: "Since 1990", value: 1990 },
  { label: "Since 2000", value: 2000 },
  { label: "Since 2010", value: 2010 },
];
export const RATINGS: { label: string; value: string | null }[] = [
  { label: "Any rating", value: null },
  { label: "Family (PG)", value: "PG" },
  { label: "Teens (PG-13)", value: "PG-13" },
  { label: "Up to R", value: "R" },
];
export const LENGTHS: { label: string; value: number | null }[] = [
  { label: "Any length", value: null },
  { label: "Under 100 min", value: 100 },
  { label: "Under 120 min", value: 120 },
  { label: "Under 150 min", value: 150 },
];
