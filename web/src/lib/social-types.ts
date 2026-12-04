// What the people routes of the api return. Mirrors api/src/social/service.ts.
import type { Visibility } from "./sync-types";
import type { Film } from "./types";

export type Relation = "self" | "none" | "requested" | "following";
export type PersonCard = { handle: string; name: string | null; relation: Relation };
export type UserProfile = PersonCard & { bio: string | null; visible: boolean; followers?: number; following?: number; lists?: ProfileList[]; diary?: DiaryEntry[]; watching?: { film: Film; since: number } };
export type WatchingNow = { handle: string; name: string | null; film: Film; since: number };
export type ProfileList = { id: string; name: string; visibility: Visibility; count: number; films: Film[] };
type Reaction = { verdict: number | null; rating: "love" | "pass" | null };
/** One dated viewing. private is only ever true on your own diary. */
export type DiaryEntry = Reaction & { film: Film; finishedAt: number; private?: boolean };
export type Activity = DiaryEntry & { handle: string; name: string | null };
export type FriendOnTitle = Reaction & { handle: string; name: string | null; watched: boolean; watchedAt: number | null };
export type Blocked = { handle: string; name: string | null };
export type ReportReason = "spam" | "harassment" | "offensive" | "other";

/** The parts of your own account that others see, or that decide what they see. */
export type SocialPatch = Partial<{ handle: string; bio: string; requiresApproval: boolean; shareActivity: boolean; showWatchingNow: boolean }>;

export const HANDLE = /^[A-Za-z0-9_]{3,20}$/;
export const displayName = (p: { handle: string; name: string | null }) => p.name?.trim() || p.handle;

export const VISIBILITY: { value: Visibility; label: string }[] = [
  { value: "private", label: "Private" },
  { value: "followers", label: "Followers" },
  { value: "public", label: "Public" },
];
export const VISIBILITY_NOTE: Record<Visibility, string> = {
  private: "Only you, and anyone you send a link to.",
  followers: "People who follow you can see it.",
  public: "Anyone signed in can see it.",
};
