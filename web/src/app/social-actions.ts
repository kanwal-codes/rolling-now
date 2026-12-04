"use server";

import { userApi, type UserResult } from "@/lib/user-api";
import type { ServerProfile } from "@/lib/sync-types";
import { HANDLE, type Activity, type Blocked, type DiaryEntry, type FriendOnTitle, type PersonCard, type Relation, type ReportReason, type SocialPatch, type UserProfile } from "@/lib/social-types";

// Server actions can be called with anything, so a handle is checked before it goes into an api path. The api decides who may do what.
const bad: UserResult<never> = { ok: false, status: 404, message: "No such person" };
const of = <T>(handle: string, run: (h: string) => Promise<UserResult<T>>) => (typeof handle === "string" && HANDLE.test(handle) ? run(handle) : Promise.resolve(bad as UserResult<T>));

export async function loadMe() {
  return userApi<ServerProfile>("GET", "/api/me");
}

export async function saveSocial(patch: SocialPatch) {
  const { handle, bio, requiresApproval, shareActivity, showWatchingNow } = patch;
  return userApi<ServerProfile>("PATCH", "/api/me", { handle, bio, requiresApproval, shareActivity, showWatchingNow });
}

export async function checkHandle(handle: string) {
  return userApi<{ available: boolean; reason: string | null }>("GET", `/api/me/handle?handle=${encodeURIComponent(String(handle).slice(0, 40))}`);
}

export async function findUsers(q: string) {
  return userApi<PersonCard[]>("GET", `/api/users/search?q=${encodeURIComponent(String(q).slice(0, 40))}`);
}

export async function loadUser(handle: string) {
  return of(handle, (h) => userApi<UserProfile>("GET", `/api/users/${h}`));
}

export async function followUser(handle: string) {
  return of(handle, (h) => userApi<{ relation: Relation }>("POST", `/api/users/${h}/follow`));
}

export async function unfollowUser(handle: string) {
  return of(handle, (h) => userApi<void>("DELETE", `/api/users/${h}/follow`));
}

export async function setBlocked(handle: string, blocked: boolean) {
  return of(handle, (h) => userApi<void>(blocked ? "POST" : "DELETE", `/api/users/${h}/block`));
}

export async function reportUser(handle: string, reason: ReportReason) {
  return of(handle, (h) => userApi<void>("POST", "/api/reports", { handle: h, reason }));
}

export async function loadPeople(which: "follow-requests" | "followers" | "following") {
  if (!["follow-requests", "followers", "following"].includes(which)) return bad as UserResult<PersonCard[]>;
  return userApi<PersonCard[]>("GET", `/api/me/${which}`);
}

export async function answerRequest(handle: string, accept: boolean) {
  return of(handle, (h) => userApi<void>("POST", `/api/me/follow-requests/${h}/${accept ? "accept" : "decline"}`));
}

export async function removeFollower(handle: string) {
  return of(handle, (h) => userApi<void>("DELETE", `/api/me/followers/${h}`));
}

export async function loadBlocks() {
  return userApi<Blocked[]>("GET", "/api/me/blocks");
}

export async function loadActivity() {
  return userApi<Activity[]>("GET", "/api/me/friends/activity");
}

export async function loadDiary() {
  return userApi<DiaryEntry[]>("GET", "/api/me/diary");
}

export async function loadFriendsOnTitle(filmId: string) {
  if (!/^\d{1,9}$/.test(filmId)) return bad as UserResult<FriendOnTitle[]>;
  return userApi<FriendOnTitle[]>("GET", `/api/me/friends/titles/movie/${filmId}`);
}
