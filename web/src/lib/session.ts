import { cookies } from "next/headers";

/** The cookie that holds the signed-in person's login token. HTTP-only, so scripts in the page can never read it. */
export const SESSION_COOKIE = "rn_session";

export const apiBase = () => process.env.API_URL?.replace(/\/$/, "");

export async function sessionToken(): Promise<string | null> {
  return (await cookies()).get(SESSION_COOKIE)?.value ?? null;
}

export async function setSession(token: string) {
  (await cookies()).set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30 });
}

export async function clearSession() {
  (await cookies()).delete(SESSION_COOKIE);
}
