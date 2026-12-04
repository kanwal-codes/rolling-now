"use client";

import Link from "next/link";
import { useEffect, type ReactNode } from "react";
import { loadDiary, loadMe, loadUser } from "@/app/social-actions";
import { useCollections } from "@/lib/collections";
import { refreshRequestCount, useRequestCount } from "@/lib/requests";
import { share } from "@/lib/share";
import { useLoad } from "@/lib/use-load";
import { useFriendsWatching } from "@/lib/use-watching";
import { Diary, listCell, listNote, ListTile, listRow } from "./diary";
import { profileLink } from "./friends-view";
import { h2, LinkRow, outline, panel, primary } from "./social";

/** On your own profile: your handle, who follows whom, and the way to Friends, follow requests and privacy. */
export function OwnSocial() {
  const me = useLoad("me", loadMe);
  const handle = me.result?.ok ? me.result.data.handle : null;
  const card = useLoad(`user:${handle}`, () => loadUser(handle!), !!handle);
  const counts = card.result?.ok ? card.result.data : null;
  const waiting = useRequestCount();
  const live = useFriendsWatching().length;
  useEffect(() => void refreshRequestCount(), []);

  return (
    <section aria-label="Friends and sharing" className="mt-10 flex max-w-[640px] flex-col gap-4">
      {me.result?.ok && (
        <>
          {handle ? (
            <p className="text-[15px] font-light tabular-nums text-white/65">
              <span className="text-white">@{handle}</span>
              {counts?.followers !== undefined && (
                <>
                  <span className="ml-4">{counts.followers} {counts.followers === 1 ? "follower" : "followers"}</span>
                  <span className="ml-4">following {counts.following}</span>
                </>
              )}
            </p>
          ) : (
            <p className="text-[15px] font-light text-white/65">Pick a handle so friends can find you.</p>
          )}
          {me.result.data.bio && <p className="text-[15px] font-light leading-6 text-white/80">{me.result.data.bio}</p>}
          <div className="flex flex-wrap gap-3">
            {handle ? (
              <button type="button" onClick={() => share(profileLink(handle), "Follow me on Rolling Now")} className={outline}>Share profile</button>
            ) : (
              <Link href="/friends" className={`${primary} !h-11`}>Pick a handle</Link>
            )}
            <Link href="/settings#privacy" className={outline}>Privacy</Link>
          </div>
        </>
      )}
      <div className={`${panel} divide-y divide-white/[0.07]`}>
        <LinkRow href="/friends" label="Friends">
          {live > 0 && <span className="text-[13px] text-amber">{live} watching now</span>}
        </LinkRow>
        <LinkRow href="/friends/requests" label="Follow requests" badge={waiting} />
      </div>
    </section>
  );
}

/** Your lists, and your diary with a lock on what only you see. "fallback" stands in for the diary until there is something in it. */
export function OwnShelf({ fallback }: { fallback: ReactNode }) {
  const lists = Object.values(useCollections()).sort((a, b) => b.at - a.at);
  const diary = useLoad("diary", loadDiary);
  const entries = diary.result?.ok ? diary.result.data : [];
  return (
    <>
      {lists.length > 0 && (
        <section className="mt-16 flex flex-col gap-4">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className={h2}>Lists</h2>
            <Link href="/library?tab=lists" className="text-[15px] text-white/60 underline decoration-white/25 underline-offset-4 hover:text-white">All lists</Link>
          </div>
          <div className={listRow}>
            {lists.map((l) => (
              <Link key={l.id} href="/library?tab=lists" className={listCell}>
                <ListTile name={l.name} films={l.films} note={listNote(l.films.length, l.visibility ?? "private")} />
              </Link>
            ))}
          </div>
        </section>
      )}
      {entries.length ? (
        <section className="mt-16 flex flex-col gap-4">
          <h2 className={h2}>Diary</h2>
          <Diary entries={entries} />
        </section>
      ) : (
        fallback
      )}
    </>
  );
}
