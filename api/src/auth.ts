import { createRemoteJWKSet, jwtVerify } from "jose";
import { HttpError } from "./http.ts";
import type { Claims } from "./user/service.ts";

/** Checks a login token and says who it names. Throws when the token is not valid. */
export type Verify = (token: string) => Promise<Claims>;

/** Accounts are Supabase Auth. An empty or non-https address (a local Supabase on http://localhost is fine too) means no sign-in is accepted. */
export function supabaseConfigured(url: string): boolean {
  return url.startsWith("https://") || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(url);
}

/**
 * Everything is public except /api/me, which needs a valid Supabase login token. People sign up and in with Supabase Auth; the web app (server side) keeps
 * the token in an HTTP-only cookie and forwards it here, and we check its signature against the project's published keys. The browser never calls this api
 * directly, so there is no CORS and no CSRF. Chat accepts a token too, but works without one.
 */
export function supabaseVerifier(supabaseUrl: string): Verify {
  if (!supabaseConfigured(supabaseUrl)) {
    return async () => {
      throw new HttpError(401, "Accounts are not configured on this server");
    };
  }
  const base = supabaseUrl.replace(/\/+$/, "");
  const keys = createRemoteJWKSet(new URL(`${base}/auth/v1/.well-known/jwks.json`));
  return async (token) => {
    const { payload } = await jwtVerify(token, keys, { issuer: `${base}/auth/v1`, audience: "authenticated", algorithms: ["ES256", "RS256"] });
    const meta = payload.user_metadata as { name?: unknown } | undefined;
    return {
      sub: String(payload.sub ?? ""),
      email: typeof payload.email === "string" ? payload.email : undefined,
      name: typeof meta?.name === "string" ? meta.name : undefined,
    };
  };
}

/** Removes a person's Supabase login, so it cannot be used to sign in again. */
export type RemoveLogin = (userId: string) => Promise<void>;

/** Without accounts there is no login to remove. With accounts but no secret key, deleting is refused rather than half done. */
export function supabaseLoginRemover(supabaseUrl: string, secretKey: string): RemoveLogin {
  if (!supabaseConfigured(supabaseUrl)) return async () => {};
  const base = supabaseUrl.replace(/\/+$/, "");
  const key = secretKey.trim();
  return async (userId) => {
    if (!key) throw new HttpError(503, "Deleting accounts is not set up on this server yet. Nothing was deleted.");
    // the newer sb_ keys go in apikey alone; the older ones are login tokens and must be the bearer too
    const headers: Record<string, string> = key.startsWith("sb_") ? { apikey: key } : { apikey: key, authorization: `Bearer ${key}` };
    const res = await fetch(`${base}/auth/v1/admin/users/${userId}`, { method: "DELETE", headers, signal: AbortSignal.timeout(10_000) }).catch(() => null);
    if (res?.ok) return;
    // already gone, e.g. a second try after the first got this far. Any other 404 (a wrong address) is a failure
    if (res?.status === 404 && ((await res.json().catch(() => null)) as { error_code?: string } | null)?.error_code === "user_not_found") return;
    console.warn(`Could not remove a Supabase login: ${res ? `status ${res.status}` : "no answer"}`);
    throw new HttpError(503, "Your account could not be deleted just now. Nothing was deleted. Try again in a moment.");
  };
}
