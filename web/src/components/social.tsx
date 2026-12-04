"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { CaretRight } from "@phosphor-icons/react";
import { followUser, unfollowUser } from "@/app/social-actions";
import { useAccount } from "@/lib/account";
import { displayName, type PersonCard, type Relation } from "@/lib/social-types";
import { toast } from "@/lib/toast";
import { Avatar } from "./profile-menu";

export const primary = "inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-white px-6 text-[15px] font-medium text-black transition-transform active:scale-[0.98] disabled:opacity-40";
export const secondary = "inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-white/10 px-5 text-[15px] text-white transition-colors hover:bg-white/15 disabled:opacity-40";
export const outline = "inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-full px-5 text-[15px] text-white/85 ring-1 ring-white/25 transition-colors hover:bg-white/10 disabled:opacity-40";
export const panel = "overflow-hidden rounded-[20px] bg-surface ring-1 ring-white/[0.07]";
export const h2 = "text-[22px] font-light leading-7 tracking-tight lg:text-[28px] lg:leading-[34px]";

export function Page({ title, action, children }: { title?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <main className="mx-auto min-h-[100dvh] max-w-[1280px] px-4 pb-32 pt-24 md:px-10 lg:px-16 lg:pt-28">
      {title && (
        <div className="mb-6 flex items-center justify-between gap-4">
          <h1 className="text-[40px] font-extralight leading-[48px] tracking-tight lg:text-[56px] lg:leading-[64px]">{title}</h1>
          {action}
        </div>
      )}
      {children}
    </main>
  );
}

/** A quiet screen with one thing to do: an empty list, a missing page, an invitation. */
export function Empty({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-[440px] flex-col items-center gap-3 py-16 text-center">
      <p className="text-balance text-[28px] font-extralight leading-[34px] tracking-tight">{title}</p>
      {text && <p className="text-[15px] font-light leading-6 text-white/60">{text}</p>}
      {children && <div className="mt-4 flex flex-wrap justify-center gap-3">{children}</div>}
    </div>
  );
}

export const Loading = () => (
  <div aria-busy="true" className="flex flex-col gap-3">
    {[0, 1, 2].map((i) => (
      <div key={i} className="h-[72px] animate-pulse rounded-[20px] bg-white/[0.05]" />
    ))}
  </div>
);

export function Failed({ message, retry }: { message: string; retry: () => void }) {
  return (
    <Empty title="That did not load." text={message}>
      <button type="button" onClick={retry} className={secondary}>
        Try again
      </button>
    </Empty>
  );
}

/** Friends and profiles need an account: anyone else is invited in instead. */
export function Members({ children }: { children: ReactNode }) {
  const account = useAccount();
  if (!account.loaded) return <Loading />;
  if (!account.enabled) return <Empty title="Accounts are not available here." />;
  if (!account.signedIn)
    return (
      <Empty title="See what your friends are watching." text="Sign in to find friends, share lists and show what you watch.">
        <Link href="/sign-up" className={primary}>Create an account</Link>
        <Link href="/sign-in" className={outline}>Sign in</Link>
      </Empty>
    );
  return children;
}

/** One person: who they are (a link to their profile) and whatever can be done about them. */
export function PersonLine({ person, note, children }: { person: { handle: string; name: string | null }; note?: string; children?: ReactNode }) {
  return (
    <li className="flex min-h-[72px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
      <Link href={`/u/${person.handle}`} className="flex min-w-0 flex-1 items-center gap-3">
        <Avatar name={displayName(person)} size={44} />
        <span className="min-w-0">
          <span className="block truncate text-[15px]">{displayName(person)}</span>
          <span className="block truncate text-[13px] font-light text-white/55">{note ?? `@${person.handle}`}</span>
        </span>
      </Link>
      {children}
    </li>
  );
}

export const People = ({ children }: { children: ReactNode }) => <ul className={`${panel} divide-y divide-white/[0.07]`}>{children}</ul>;

/** A row that leads somewhere, with an optional count in a white badge. */
export function LinkRow({ href, label, badge, children }: { href: string; label: string; badge?: number; children?: ReactNode }) {
  return (
    <Link href={href} className="flex min-h-14 items-center gap-3 px-4 py-3 text-[15px] transition-colors hover:bg-white/[0.04]">
      <span className="flex-1">{label}</span>
      {children}
      {!!badge && <span className="grid h-6 min-w-6 place-items-center rounded-full bg-white px-1.5 text-[13px] font-medium tabular-nums text-black">{badge}</span>}
      <CaretRight size={18} className="text-white/50" />
    </Link>
  );
}

/** Follow, take a request back, or stop following. The button names where things stand. */
export function FollowButton({ person, onChange }: { person: Pick<PersonCard, "handle" | "name" | "relation">; onChange?: (relation: Relation) => void }) {
  const [now, setNow] = useState(person.relation);
  const [busy, setBusy] = useState(false);
  const press = async () => {
    setBusy(true);
    const res = now === "none" ? await followUser(person.handle) : await unfollowUser(person.handle);
    setBusy(false);
    if (!res.ok) return toast({ key: `follow:${person.handle}`, text: res.message || "That did not save. Try again" });
    const next: Relation = now === "none" ? (res.data as { relation: Relation }).relation : "none";
    setNow(next);
    onChange?.(next);
  };
  return (
    <button
      type="button"
      disabled={busy}
      onClick={press}
      title={now === "requested" ? "Press to take your request back" : now === "following" ? "Press to stop following" : undefined}
      className={now === "none" ? `${primary} !h-11 !px-5` : outline}
    >
      {now === "none" ? "Follow" : now === "requested" ? "Requested" : "Following"}
    </button>
  );
}
