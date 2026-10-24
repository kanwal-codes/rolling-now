import { cacheLife } from "next/cache";
import { api } from "./api";
import { samplePerson } from "./sample";
import type { PersonDetail } from "./types";

type TMPerson = {
  id: number;
  name: string;
  biography: string;
  birthday: string | null;
  place_of_birth: string | null;
  profile_path: string | null;
  known_for_department: string;
  movie_credits: {
    cast: { id: number; title: string; character: string; release_date?: string; overview: string; poster_path: string | null; backdrop_path: string | null; popularity: number }[];
    crew: { id: number; title: string; job: string; release_date?: string; overview: string; poster_path: string | null; backdrop_path: string | null; popularity: number }[];
  };
};

export async function getPerson(id: string): Promise<PersonDetail | null> {
  "use cache";
  cacheLife("days");
  const fromApi = await api<PersonDetail>(`/api/people/${encodeURIComponent(id)}`);
  if (fromApi) return fromApi;

  // The api did not answer (down, or no such record there): what follows is a stand-in, so it is kept for minutes, not hours, and the real thing takes over once the api is back.
  cacheLife("minutes");

  if (!process.env.TMDB_READ_TOKEN) return samplePerson(id);
  try {
    const url = new URL(`https://api.themoviedb.org/3/person/${encodeURIComponent(id)}`);
    url.searchParams.set("append_to_response", "movie_credits");
    const res = await fetch(url, { headers: { Authorization: `Bearer ${process.env.TMDB_READ_TOKEN}`, accept: "application/json" } });
    if (res.status === 404) return null;
    if (!res.ok) return samplePerson(id);
    const d = (await res.json()) as TMPerson;
    const directing = d.known_for_department === "Directing";
    const rows = [
      ...d.movie_credits.cast.map((c) => ({ ...c, job: c.character || "Actor", rank: directing ? 1 : 0 })),
      ...d.movie_credits.crew.filter((c) => c.job === "Director").map((c) => ({ ...c, job: "Director", rank: directing ? 0 : 1 })),
    ];
    const seen = new Set<number>();
    const films = rows
      .filter((r) => r.poster_path && !seen.has(r.id) && seen.add(r.id))
      .sort((a, b) => b.popularity - a.popularity)
      .slice(0, 36)
      .map((r) => ({
        id: String(r.id),
        title: r.title,
        year: Number((r.release_date ?? "").slice(0, 4)) || 0,
        overview: r.overview,
        tagline: "",
        poster: `https://image.tmdb.org/t/p/w500${r.poster_path}`,
        backdrop: r.backdrop_path ? `https://image.tmdb.org/t/p/w1280${r.backdrop_path}` : null,
        thumb: r.backdrop_path ? `https://image.tmdb.org/t/p/w780${r.backdrop_path}` : null,
        logo: null,
        job: r.job,
      }));
    return {
      id: String(d.id),
      name: d.name,
      photo: d.profile_path ? `https://image.tmdb.org/t/p/w500${d.profile_path}` : null,
      known: d.known_for_department,
      bio: d.biography,
      born: d.birthday ?? undefined,
      place: d.place_of_birth ?? undefined,
      films,
      source: "tmdb",
    };
  } catch {
    return samplePerson(id);
  }
}
