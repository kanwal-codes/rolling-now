"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MagnifyingGlass } from "@phosphor-icons/react";
import { findUsers, loadMe } from "@/app/social-actions";
import { share } from "@/lib/share";
import { useLoad } from "@/lib/use-load";
import { profileLink } from "./friends-view";
import { Empty, Failed, FollowButton, Loading, Members, Page, panel, People, PersonLine, primary, secondary } from "./social";

function Find() {
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  const me = useLoad("me", loadMe);
  const found = useLoad(`find:${q}`, () => findUsers(q), q.length >= 2);
  const handle = me.result?.ok ? me.result.data.handle : null;

  return (
    <div className="flex max-w-[640px] flex-col gap-4">
      <label className="flex h-[52px] items-center gap-3 rounded-full bg-white/[0.08] px-5 ring-1 ring-white/15 focus-within:ring-2 focus-within:ring-white/70">
        <MagnifyingGlass size={20} className="text-white/60" />
        <span className="sr-only">Handle or name</span>
        <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Handle or name" autoComplete="off" autoCapitalize="none" maxLength={30} className="min-w-0 flex-1 bg-transparent text-[17px] outline-none placeholder:text-white/45" />
      </label>
      {me.result?.ok && (
        <div className={`${panel} flex items-center gap-3 p-4`}>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-light text-white/55">Your handle</p>
            <p className="truncate text-[17px]">{handle ? `@${handle}` : "Not picked yet"}</p>
          </div>
          {handle ? (
            <button type="button" onClick={() => share(profileLink(handle), "Follow me on Rolling Now")} className={secondary}>Copy link</button>
          ) : (
            <Link href="/friends" className={`${primary} !h-11`}>Pick one</Link>
          )}
        </div>
      )}
      {q.length >= 2 &&
        (!found.result ? (
          <Loading />
        ) : !found.result.ok ? (
          <Failed message={found.result.message} retry={found.reload} />
        ) : found.result.data.length === 0 ? (
          <Empty title="Nobody found." text="Check the handle, or ask them to share their profile link." />
        ) : (
          <People>
            {found.result.data.map((p) => (
              <PersonLine key={p.handle} person={p}>
                <FollowButton person={p} />
              </PersonLine>
            ))}
          </People>
        ))}
    </div>
  );
}

export function FindFriends() {
  return (
    <Page title="Find friends">
      <Members>
        <Find />
      </Members>
    </Page>
  );
}
