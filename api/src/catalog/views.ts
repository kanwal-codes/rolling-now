/** JSON shapes. They mirror web/src/lib/types.ts, so the web app needs no mapping. */

import type { FilmAwards } from "./awards.ts";

/** date is set on New / Coming soon rows, job on a person's filmography; both are left out otherwise. */
export interface Film {
  id: string;
  title: string;
  year: number;
  runtime: number | null;
  overview: string;
  tagline: string;
  poster: string | null;
  backdrop: string | null;
  thumb: string | null;
  logo: string | null;
  date?: string;
  job?: string;
}

export interface Home {
  source: string;
  picks: Film[];
  trending: Film[];
  top: Film[];
  moods: Record<string, Film[]>;
  /** Left out when there are no awards on file for anything in the catalogue. */
  awards?: AwardShelf;
}

export type AwardFilm = Film & { awards: FilmAwards };

/** Award winners for Discover: the newest Oscar ceremony, the most Oscars ever, and Hindi films honoured in India. */
export interface AwardShelf {
  ceremony: number;
  latest: AwardFilm[];
  most: AwardFilm[];
  hindi: AwardFilm[];
}

export interface Credit {
  id: string;
  name: string;
}

export interface Person {
  id: string;
  name: string;
  role: string;
  photo: string | null;
}

export interface Provider {
  id: number;
  name: string;
  logo: string | null;
}

export interface Availability {
  flatrate: Provider[];
  free: Provider[];
  ads: Provider[];
  rent: Provider[];
  buy: Provider[];
}

/** The enrichment layer for a film (movie_tag). Fields are null when the model could not tell. */
export interface Vibe {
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
}

/** A row of films on a film's page: more like it, more of its genres, more from its director or lead, and one that is deliberately different. */
export interface MoreRow {
  id: string;
  title: string;
  reason: string;
  films: Film[];
}

export interface FilmDetail {
  id: string;
  title: string;
  year: number;
  runtime: number | null;
  overview: string;
  tagline: string;
  poster: string | null;
  backdrop: string | null;
  thumb: string | null;
  logo: string | null;
  genres: string[];
  directors: Credit[];
  cast: Person[];
  score: number | null;
  votes: number | null;
  certification: string | null;
  releaseDate: string | null;
  language: string;
  countries: string[];
  moods: string[];
  similar: Film[];
  /** All the rows under the film, "More like this" first. Each film appears once across them. */
  more: MoreRow[];
  availability: Record<string, Availability>;
  vibe: Vibe | null;
  awards?: FilmAwards;
  /** YouTube key of the best trailer, when there is one. */
  trailer: string | null;
  /** Regions where the film is in cinemas now (released in the last 45 days, theatrically). */
  inTheatres: string[];
}

export interface NewFilms {
  source: string;
  nowPlaying: Film[];
  upcoming: Film[];
  landed: Film[];
}

export interface PersonDetail {
  id: string;
  name: string;
  photo: string | null;
  known: string;
  bio: string;
  born: string | null;
  place: string | null;
  films: Film[];
  source: string;
}
