// The Rolling Now api. When API_URL is set the data functions try it first and fall back to
// TMDB directly or to the bundled sample films, so the app still runs without the backend.
const base = process.env.API_URL?.replace(/\/$/, "");

/** The parsed JSON, or null when the api is not configured, unreachable, or has no such resource. */
export async function api<T>(path: string): Promise<T | null> {
  if (!base) return null;
  try {
    const res = await fetch(base + path, { headers: { accept: "application/json" } });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}
