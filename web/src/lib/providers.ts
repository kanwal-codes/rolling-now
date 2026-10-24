import { cacheLife } from "next/cache";
import { api } from "./api";
import { SAMPLE_PROVIDERS } from "./sample";
import type { Provider } from "./types";

// Streaming services available in a region (TMDB, powered by JustWatch), or a sample list without a token.
export async function getProviders(region: string): Promise<Provider[]> {
  "use cache";
  cacheLife("days");
  const fromApi = await api<Provider[]>(`/api/providers?region=${encodeURIComponent(region)}`);
  if (fromApi?.length) return fromApi;

  // The api did not answer (down, or no such record there): what follows is a stand-in, so it is kept for minutes, not hours, and the real thing takes over once the api is back.
  cacheLife("minutes");

  if (!process.env.TMDB_READ_TOKEN) return SAMPLE_PROVIDERS;
  try {
    const url = new URL("https://api.themoviedb.org/3/watch/providers/movie");
    url.searchParams.set("watch_region", region);
    const res = await fetch(url, { headers: { Authorization: `Bearer ${process.env.TMDB_READ_TOKEN}`, accept: "application/json" } });
    if (!res.ok) return SAMPLE_PROVIDERS;
    const data = (await res.json()) as { results: { provider_id: number; provider_name: string; logo_path: string | null; display_priorities?: Record<string, number> }[] };
    return data.results
      .sort((a, b) => (a.display_priorities?.[region] ?? 999) - (b.display_priorities?.[region] ?? 999))
      .slice(0, 36)
      .map((p) => ({ id: p.provider_id, name: p.provider_name, logo: p.logo_path ? `https://image.tmdb.org/t/p/w92${p.logo_path}` : null }));
  } catch {
    return SAMPLE_PROVIDERS;
  }
}
