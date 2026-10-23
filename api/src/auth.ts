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
