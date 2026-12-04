"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Plus } from "@phosphor-icons/react";
import { loadActivity, loadMe, loadPeople } from "@/app/social-actions";
import { ago, dayGroup } from "@/lib/dates";
import { theirLabel } from "@/lib/library";
import { setRequestCount } from "@/lib/requests";
import { displayName, type Activity } from "@/lib/social-types";
import { share } from "@/lib/share";
import { useLoad } from "@/lib/use-load";
import { Thumb } from "./diary";
import { HandleForm } from "./handle-form";
import { Avatar } from "./profile-menu";
import { WatchingCards } from "./watching";
import { Empty, Failed, h2, LinkRow, Loading, Members, Page, panel, People, PersonLine, primary, secondary } from "./social";

export const profileLink = (handle: string) => `${location.origin}/u/${handle}`;

/** What the people you follow finished, under Today, This week and Earlier. */
function Lately({ items }: { items: Activity[] }) {
  return (
    <>
      {["Today", "This week", "Earlier"].map((group) => {
        const rows = items.filter((a) => dayGroup(a.finishedAt) === group);
        if (!rows.length) return null;
        return (
          <div key={group}>
            <h3 className="mb-2 text-[13px] font-light text-white/55">{group}</h3>
            <ul className={`${panel} divide-y divide-white/[0.07]`}>
              {rows.map((a) => (
                <li key={`${a.handle}:${a.film.id}:${a.finishedAt}`} className="flex min-h-24 items-center gap-3 px-4 py-3">
                  <Link href={`/u/${a.handle}`} aria-label={displayName(a)} className="shrink-0">
                    <Avatar name={displayName(a)} size={44} />
                  </Link>
                  <Link href={`/film/${a.film.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-light text-white/55">{displayName(a)} finished</span>
                      <span className="block truncate text-[17px] leading-6">{a.film.title}</span>
                      <span className="block text-[13px] font-light text-white/55 first-letter:uppercase">{[theirLabel(a), ago(a.finishedAt)].filter(Boolean).join(", ")}</span>
                    </span>
                    <Thumb film={a.film} />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </>
  );
}

function Friends() {
  const me = useLoad("me", loadMe);
  const handle = me.result?.ok ? me.result.data.handle : null;
  const following = useLoad("following", () => loadPeople("following"), !!handle);
  const requests = useLoad("requests", () => loadPeople("follow-requests"), !!handle);
  const activity = useLoad("activity", loadActivity, !!handle);
  const waiting = requests.result?.ok ? requests.result.data : [];
  useEffect(() => {
    if (requests.result?.ok) setRequestCount(requests.result.data.length);
  }, [requests.result]);

  if (!me.result) return <Loading />;
  if (!me.result.ok) return <Failed message={me.result.message} retry={me.reload} />;
  if (!handle)
    return (
      <div className="mx-auto flex max-w-[440px] flex-col gap-6 py-6 text-center">
        <div>
          <h2 className="text-[28px] font-extralight leading-[34px] tracking-tight">Pick a handle</h2>
          <p className="mt-3 text-[15px] font-light leading-6 text-white/60">Friends find you by it. Your email is never shown. You start private.</p>
        </div>
        <HandleForm onSaved={me.reload} />
      </div>
    );
  if (!following.result) return <Loading />;
  if (!following.result.ok) return <Failed message={following.result.message} retry={following.reload} />;
  const friends = following.result.data.filter((p) => p.relation === "following");

  const requestCard = waiting.length > 0 && (
    <div className={panel}>
      <LinkRow href="/friends/requests" label={waiting.length === 1 ? `${displayName(waiting[0])} asked to follow you` : "Follow requests"} badge={waiting.length} />
    </div>
  );

  if (!friends.length)
    return (
      <div className="flex flex-col gap-6">
        {requestCard}
        <Empty title="See what your friends are watching." text="Follow someone and what they watch shows up here.">
          <Link href="/friends/find" className={primary}>Find friends</Link>
          <button type="button" onClick={() => share(profileLink(handle), "Follow me on Rolling Now")} className={`${secondary} !h-12`}>Share my handle</button>
        </Empty>
      </div>
    );

  return (
    <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-12">
      <aside className="contents lg:order-2 lg:flex lg:flex-col lg:gap-8">
        {requestCard}
        <section className="order-3 flex flex-col gap-4">
          <h2 className={h2}>You follow</h2>
          <People>
            {friends.map((p) => (
              <PersonLine key={p.handle} person={p} />
            ))}
          </People>
        </section>
      </aside>
      <div className="order-2 flex min-w-0 flex-col gap-8 lg:order-1">
        <WatchingCards />
        <section className="flex flex-col gap-4">
          <h2 className={h2}>Lately</h2>
          {!activity.result ? (
            <Loading />
          ) : !activity.result.ok ? (
            <Failed message={activity.result.message} retry={activity.reload} />
          ) : activity.result.data.length ? (
            <Lately items={activity.result.data} />
          ) : (
            <p className={`${panel} p-4 text-[15px] font-light text-white/60`}>Nothing yet. What the people you follow finish shows up here.</p>
          )}
        </section>
      </div>
    </div>
  );
}

export function FriendsView() {
  return (
    <Page
      title="Friends"
      action={
        <Link href="/friends/find" aria-label="Find friends" title="Find friends" className="grid size-12 shrink-0 place-items-center rounded-full bg-white/10 transition-colors hover:bg-white/15">
          <Plus size={20} />
        </Link>
      }
    >
      <Members>
        <Friends />
      </Members>
    </Page>
  );
}
