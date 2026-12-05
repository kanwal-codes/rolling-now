import { cookies } from "next/headers";
import { refresh, type Tokens } from "./supabase-auth";

/** The Supabase login lives in two HTTP-only cookies, so scripts in the page can never read it. */
const ACCESS = "rn_access";
const REFRESH = "rn_refresh";

export const apiBase = () => process.env.API_URL?.replace(/\/$/, "");

/** Tells the api which visitor this is, for the chat's daily limit. Vercel replaces x-forwarded-for between the two apps, so the address travels in its own header with a secret only they hold. */
export function visitorHeaders(incoming: { get(name: string): string | null }): Record<string, string> {
  const secret = process.env.CHAT_PROXY_SECRET;
  const ip = incoming.get("x-forwarded-for")?.split(",")[0].trim();
  return secret && ip ? { "x-visitor-ip": ip, "x-proxy-secret": secret } : {};
}

const expiry = (jwt: string): number => {
  try {
    return (JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString()) as { exp?: number }).exp ?? 0;
  } catch {
    return 0;
  }
};

/** A claim from the login token (it was issued by Supabase to this browser, so the cookie it came from is what is trusted, not the claim). */
export function tokenClaim(jwt: string, name: string): string | undefined {
  try {
    const v = (JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString()) as Record<string, unknown>)[name];
    return typeof v === "string" ? v : undefined;
  } catch {
    return undefined;
  }
}

export async function setSession(t: Tokens) {
  const jar = await cookies();
  const options = { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30 } as const;
  jar.set(ACCESS, t.access_token, options);
  jar.set(REFRESH, t.refresh_token, options);
}

export async function clearSession() {
  const jar = await cookies();
  jar.delete(ACCESS);
  jar.delete(REFRESH);
}

/** The access token to send to the api, or null when nobody is signed in. Access tokens last an hour; an old one is swapped for a fresh one using the refresh token. */
export async function sessionToken(): Promise<string | null> {
  const jar = await cookies();
  const access = jar.get(ACCESS)?.value;
  if (access && expiry(access) > Date.now() / 1000 + 30) return access;
  const old = jar.get(REFRESH)?.value;
  if (!old) return null;
  const fresh = await refresh(old);
  try {
    if (fresh) await setSession(fresh);
    else if (fresh === null) await clearSession(); // the login was revoked or has expired for good; a service out of reach keeps it
  } catch {
    // while a page is rendering cookies cannot be changed; the next action or request will save the new tokens
  }
  return fresh?.access_token ?? null;
}
