"use server";

import { apiBase, clearSession, sessionToken, setSession } from "@/lib/session";

export type AuthResult = { ok: true } | { ok: false; error: string };
export type SessionInfo = { enabled: boolean; signedIn: boolean; id?: string; name?: string; email?: string };

async function authenticate(path: "register" | "login", body: { email: string; password: string; name?: string }): Promise<AuthResult> {
  const base = apiBase();
  if (!base) return { ok: false, error: "Accounts are not set up on this copy of Rolling Now." };
  try {
    const res = await fetch(`${base}/api/auth/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), cache: "no-store" });
    if (!res.ok) {
      let message = "";
      try {
        message = ((await res.json()) as { message?: string }).message ?? "";
      } catch {}
      return { ok: false, error: message || (res.status === 503 ? "Accounts are not available right now." : "Something went wrong. Try again.") };
    }
    const { token } = (await res.json()) as { token: string };
    await setSession(token);
    return { ok: true };
  } catch {
    return { ok: false, error: "Could not reach the server. Try again in a moment." };
  }
}

export async function signUp(input: { email: string; password: string; name?: string }): Promise<AuthResult> {
  return authenticate("register", input);
}

export async function signIn(input: { email: string; password: string }): Promise<AuthResult> {
  return authenticate("login", input);
}

export async function signOut() {
  await clearSession();
}

/** Who is signed in on this browser, if anyone. Accounts need the api, so without one they are simply off and everything stays local. */
export async function currentSession(): Promise<SessionInfo> {
  const base = apiBase();
  if (!base) return { enabled: false, signedIn: false };
  const token = await sessionToken();
  if (!token) return { enabled: true, signedIn: false };
  try {
    const res = await fetch(`${base}/api/me/session`, { headers: { authorization: `Bearer ${token}` }, cache: "no-store" });
    if (res.status === 401) {
      await clearSession(); // expired, or the account was deleted
      return { enabled: true, signedIn: false };
    }
    if (!res.ok) return { enabled: false, signedIn: false };
    const u = (await res.json()) as { id: string; name?: string | null; email?: string };
    return { enabled: true, signedIn: true, id: u.id, name: u.name ?? undefined, email: u.email };
  } catch {
    return { enabled: false, signedIn: false }; // the api is down: keep the cookie, work locally
  }
}
