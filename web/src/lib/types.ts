export type MoodKey = "cozy" | "lively" | "romantic" | "thoughtful" | "tense" | "eerie";

// TMDB genre ids per mood ("|" means any of). Real mood tags replace this later.
export const MOODS: { key: MoodKey; label: string; genres: string }[] = [
  { key: "cozy", label: "Cozy", genres: "10751|35" },
  { key: "lively", label: "Lively", genres: "35|12|16" },
  { key: "romantic", label: "Romantic", genres: "10749" },
  { key: "thoughtful", label: "Thoughtful", genres: "18|878" },
  { key: "tense", label: "Tense", genres: "53|80" },
  { key: "eerie", label: "Eerie", genres: "27|9648" },
];

export type Film = {
  id: string;
  title: string;
  year: number;
  runtime?: number;
  overview: string;
  tagline: string;
  poster: string | null;
  backdrop: string | null;
  thumb: string | null;
  logo: string | null;
  date?: string; // ISO release date, set for New / Coming soon
};

export type Home = {
  source: "tmdb" | "sample";
  picks: Film[];
  trending: Film[];
  /** Released films with enough votes, by popularity. Missing from an older api and from the sample films. */
  top?: Film[];
  moods: Record<MoodKey, Film[]>;
  /** Missing from an older api, the sample films, and a catalogue with no awards on file. */
  awards?: AwardShelf;
};

export type FilmAwards = {
  /** null when the film has won no Oscar. count and nominations are null when only the category names are known. */
  oscars: { count: number | null; nominations: number | null; bestPicture: boolean; categories: string[] } | null;
  /** Oscar categories it was nominated in, for a film that won none. */
  nominated: string[];
  /** Other awarding bodies. Their lists can have gaps, so they are named and never totalled. */
  others: { body: string; categories: string[] }[];
};

export type AwardFilm = Film & { awards: FilmAwards };

export type AwardShelf = { ceremony: number; latest: AwardFilm[]; most: AwardFilm[]; hindi: AwardFilm[] };


export type Credit = { id: string; name: string };
export type Person = Credit & { role: string; photo?: string | null };

export type NewFilms = { source: "tmdb" | "sample"; nowPlaying: Film[]; upcoming: Film[]; landed: Film[] };
export type PersonDetail = {
  id: string;
  name: string;
  photo: string | null;
  known: string;
  bio: string;
  born?: string;
  place?: string;
  films: (Film & { job: string })[];
  source: "tmdb" | "sample";
};

export type Provider = { id: number; name: string; logo: string | null };
export type RegionAvailability = { link?: string; flatrate: Provider[]; free: Provider[]; ads: Provider[]; rent: Provider[]; buy: Provider[] };
export const REGIONS = [
  { code: "CA", name: "Canada" },
  { code: "IN", name: "India" },
  { code: "US", name: "United States" },
  { code: "GB", name: "United Kingdom" },
] as const;

// The enrichment layer: AI-generated tags. Fields are null when the model could not tell.
export type Vibe = {
  summary: string | null;
  moods: string[];
  energy: number | null;
  emotionalIntensity: number | null;
  pacing: string | null;
  romanceLevel: number | null;
  suspense: number | null;
  humor: string[];
  contexts: string[];
  confidence: number;
};

export type FilmDetail = Film & {
  genres: string[];
  directors: Credit[];
  cast: Person[]; // billing order, up to 40
  crew?: Person[]; // the key behind-the-camera credits; role holds the job
  score?: number;
  votes?: number;
  certification?: string;
  releaseDate?: string;
  language?: string;
  countries: string[];
  moods: MoodKey[];
  similar: Film[];
  /** The rows under the film (more like it, its genres, its director, something different), each film once. Older data has only similar. */
  more?: { id: string; title: string; reason: string; films: Film[] }[];
  availability: Record<string, RegionAvailability>;
  vibe?: Vibe | null;
  awards?: FilmAwards;
  /** YouTube key of the trailer, when there is one. */
  trailer?: string | null;
  /** Regions where the film is in cinemas now. */
  inTheatres?: string[];
};
