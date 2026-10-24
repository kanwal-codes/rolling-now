import { api } from "./api";
import type { Film } from "./types";

export type SharedList = { name: string; by: string | null; films: Film[] };

/** A list opened through its public link, or null when the link is wrong or sharing was turned off. */
export async function getSharedList(token: string): Promise<SharedList | null> {
  return api<SharedList>(`/api/lists/shared/${encodeURIComponent(token)}`);
}
