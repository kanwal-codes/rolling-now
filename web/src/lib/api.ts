// The Rolling Now api. When API_URL is set the data functions try it first and fall back to
// TMDB directly or to the bundled sample films, so the app still runs without the backend.
const base = process.env.API_URL?.replace(/\/$/, "");

/** The parsed JSON and the response headers, or null when the api is not configured, unreachable, or has no such resource. */
export async function apiGet<T>(path: string): Promise<{ data: T; headers: Headers } | null> {
  if (!base) return null;
  try {
    const res = await fetch(base + path, { headers: { accept: "application/json" } });
    return res.ok ? { data: (await res.json()) as T, headers: res.headers } : null;
  } catch {
    return null;
  }
}

/** The parsed JSON alone. */
export async function api<T>(path: string): Promise<T | null> {
  return (await apiGet<T>(path))?.data ?? null;
}

/** POST JSON. Distinguishes "api not available" (null) from an api answer that says no, so callers can show the api's message. */
export async function apiPost<T>(path: string, body: unknown, extra: Record<string, string> = {}): Promise<{ ok: true; data: T } | { ok: false; status: number; message: string } | null> {
  if (!base) return null;
  try {
    const res = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json", accept: "application/json", ...extra }, body: JSON.stringify(body), cache: "no-store" });
    if (res.ok) return { ok: true, data: (await res.json()) as T };
    let message = "";
    try {
      message = ((await res.json()) as { message?: string }).message ?? "";
    } catch {}
    return { ok: false, status: res.status, message };
  } catch {
    return null;
  }
}
