"use server";

import { headers } from "next/headers";
import { apiBase, clearSession, sessionToken, setSession, tokenClaim } from "@/lib/session";
import * as supabase from "@/lib/supabase-auth";
import { userApi } from "@/lib/user-api";

export type AuthResult = { ok: true; confirm?: boolean } | { ok: false; error: string };
export type SessionInfo = { enabled: boolean; signedIn: boolean; id?: string; name?: string; email?: string };

const off: AuthResult = { ok: false, error: "Accounts are not set up on this copy of Rolling Now." };
const enabled = () => !!apiBase() && supabase.authConfigured();

/** With email confirmation on, a new account has no login yet: it is created, and the person is told to open the email we sent. */
export async function signUp(input: { email: string; password: string; name?: string }): Promise<AuthResult> {
  if (!enabled()) return off;
  const res = await supabase.signUp(input.email.trim(), input.password, input.name?.trim() || undefined);
  if (!res.ok) return res;
  if (!res.tokens) return { ok: true, confirm: true };
  await setSession(res.tokens);
  return { ok: true };
}

export async function signIn(input: { email: string; password: string }): Promise<AuthResult> {
  if (!enabled()) return off;
  const res = await supabase.signIn(input.email.trim(), input.password);
  if (!res.ok) return res;
  await setSession(res.tokens);
  return { ok: true };
}

export async function signOut() {
  const token = await sessionToken();
  if (token) await supabase.logout(token);
  await clearSession();
}

/** Who is signed in on this browser, if anyone. Accounts need both the api and Supabase; without them everything stays local. */
export async function currentSession(): Promise<SessionInfo> {
  const base = apiBase();
  if (!enabled() || !base) return { enabled: false, signedIn: false };
  const token = await sessionToken();
  if (!token) return { enabled: true, signedIn: false };
  try {
    const res = await fetch(`${base}/api/me/session`, { headers: { authorization: `Bearer ${token}` }, cache: "no-store" });
    if (res.status === 401) {
      await clearSession();
      return { enabled: true, signedIn: false };
    }
    if (!res.ok) return { enabled: false, signedIn: false };
    const u = (await res.json()) as { id: string; name?: string | null; email?: string };
    return { enabled: true, signedIn: true, id: u.id, name: u.name ?? undefined, email: u.email };
  } catch {
    return { enabled: false, signedIn: false }; // the api is down: keep the login, work locally
  }
}

/** The confirmation email's link lands on the site with the login in the address. Check it is real before keeping it. */
export async function adoptSession(access: string, refresh: string): Promise<boolean> {
  if (!enabled() || !(await supabase.isValid(access))) return false;
  await setSession({ access_token: access, refresh_token: refresh });
  return true;
}

/** Sends the reset email. Always answers the same, so nobody can find out which emails have accounts. */
export async function requestPasswordReset(email: string): Promise<void> {
  if (!enabled()) return;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  await supabase.recover(email.trim(), `${proto}://${host}/reset-password`);
}

/** The reset email's link carries a short-lived login; with it the person may choose a new password, and are then signed in. */
export async function finishPasswordReset(access: string, refresh: string, password: string): Promise<AuthResult> {
  if (!enabled()) return off;
  const res = await supabase.updatePassword(access, password);
  if (!res.ok) return res;
  await setSession({ access_token: access, refresh_token: refresh });
  return { ok: true };
}

/** Sends the confirmation email again. Says nothing about whether the address has an account. */
export async function resendConfirmation(email: string): Promise<void> {
  if (!enabled()) return;
  await supabase.resend(email.trim());
}

/** Changing the password needs the current one, so a borrowed, still-signed-in browser cannot lock the owner out. */
export async function changePassword(current: string, next: string): Promise<AuthResult> {
  if (!enabled()) return off;
  const token = await sessionToken();
  const email = token ? tokenClaim(token, "email") : undefined;
  if (!token || !email) return { ok: false, error: "Sign in again to change your password." };
  const check = await supabase.signIn(email, current);
  if (!check.ok) return { ok: false, error: "Your current password is not right." };
  const res = await supabase.updatePassword(token, next);
  return res.ok ? { ok: true } : res;
}

/** Deletes the account for good. Asks for the password, like changing it, so a borrowed, still-signed-in browser cannot do it. */
export async function deleteAccount(password: string): Promise<AuthResult> {
  if (!enabled()) return off;
  const token = await sessionToken();
  const email = token ? tokenClaim(token, "email") : undefined;
  if (!token || !email) return { ok: false, error: "Sign in again to delete your account." };
  const check = await supabase.signIn(email, password);
  if (!check.ok) return { ok: false, error: check.error.replace("Wrong email or password.", "That password is not right.") };
  const res = await userApi("DELETE", "/api/me");
  if (!res.ok) return { ok: false, error: res.message || "Your account could not be deleted. Try again in a moment." };
  await clearSession();
  return { ok: true };
}
