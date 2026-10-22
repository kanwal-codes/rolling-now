import { auth } from "@clerk/nextjs/server";
import { clerkConfigured } from "./clerk-config";

export type UserResult<T> = { ok: true; data: T } | { ok: false; status: number; message: string };

/** Calls the api as the signed-in person: their Clerk session token goes along as a bearer token. Server-side only. */
export async function userApi<T>(method: "GET" | "PUT" | "PATCH" | "POST" | "DELETE", path: string, body?: unknown): Promise<UserResult<T>> {
  const base = process.env.API_URL?.replace(/\/$/, "");
  if (!base || !clerkConfigured) return { ok: false, status: 503, message: "Accounts are not available" };
  const { userId, getToken } = await auth();
  const token = userId ? await getToken() : null;
  if (!token) return { ok: false, status: 401, message: "Not signed in" };
  try {
    const res = await fetch(base + path, {
      method,
      headers: { authorization: `Bearer ${token}`, accept: "application/json", ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
    if (!res.ok) {
      let message = "";
      try {
        message = ((await res.json()) as { message?: string }).message ?? "";
      } catch {}
      return { ok: false, status: res.status, message };
    }
    return { ok: true, data: (res.status === 204 ? undefined : await res.json()) as T };
  } catch {
    return { ok: false, status: 503, message: "The api could not be reached" };
  }
}
