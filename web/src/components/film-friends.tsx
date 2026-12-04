"use client";

import Link from "next/link";
import { loadFriendsOnTitle } from "@/app/social-actions";
import { useAccount } from "@/lib/account";
import { watchedWhen } from "@/lib/dates";
import { library, theirLabel, type Entry, type Meta } from "@/lib/library";
import { displayName } from "@/lib/social-types";
import type { Film } from "@/lib/types";
import { useLoad } from "@/lib/use-load";
import { Switch } from "./controls";
import { Avatar } from "./profile-menu";
import { h2 } from "./social";
import { useSyncStatus } from "./sync-provider";

const glass = "rounded-[20px] bg-black/30 ring-1 ring-white/10 backdrop-blur-md";
const real = (film: Film) => /^\d+$/.test(film.id); // sample films are not in the account

/** What the people you follow made of this film. Nothing to say, no section. */
export function FilmFriends({ film, limit }: { film: Film; limit?: number }) {
  const account = useAccount();
  const got = useLoad(`on:${film.id}`, () => loadFriendsOnTitle(film.id), account.signedIn && real(film));
  const friends = got.result?.ok ? got.result.data.slice(0, limit) : [];
  if (!friends.length) return null;
  return (
    <section>
      <h2 className={`mb-3 ${h2}`}>Your friends</h2>
      <ul className={`${glass} divide-y divide-white/[0.07]`}>
        {friends.map((f) => (
          <li key={f.handle}>
            <Link href={`/u/${f.handle}`} className="flex min-h-16 items-center gap-3 px-4 py-2">
              <Avatar name={displayName(f)} size={40} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px]">{displayName(f)}</span>
                {f.watched && <span className="block text-[13px] font-light text-white/60">{f.watchedAt ? watchedWhen(f.watchedAt) : "Watched"}</span>}
              </span>
              <span className="shrink-0 text-sm text-white/90">{theirLabel(f) ?? "Watched"}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One switch that keeps everything about this film from everyone else. */
export function KeepPrivate({ film, entry, meta }: { film: Film; entry?: Entry; meta: Meta }) {
  const account = useAccount();
  const status = useSyncStatus();
  if (!account.signedIn || !real(film)) return null;
  return (
    <div className={`${glass} flex items-center gap-4 px-4 py-3`}>
      <div className="min-w-0 flex-1">
        <p className="text-[15px]">Keep this film private</p>
        <p className="mt-0.5 text-[13px] font-light leading-[18px] text-white/60">Nobody sees that you saved, watched or rated it.</p>
      </div>
      <Switch label="Keep this film private" on={!!entry?.private} disabled={status !== "ready"} onChange={() => library.togglePrivate(film, meta)} />
    </div>
  );
}
