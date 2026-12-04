"use client";

import Link from "next/link";
import { useMemo } from "react";
import { ratingLabel, useLibrary } from "@/lib/library";
import { useCollections } from "@/lib/collections";
import { useSettings } from "@/lib/settings";
import { useAccount } from "@/lib/account";
import { REGIONS } from "@/lib/types";
import { buildProfile, headline } from "@/lib/taste";
import { Avatar } from "./profile-menu";
import { PosterCard } from "./poster-card";
import { OwnShelf, OwnSocial } from "./own-social";

const btn = "rounded-full px-6 py-3 text-[15px] ring-1 ring-white/20 text-white/85 transition-colors hover:bg-white/10";

export function ProfileView() {
  const local = useSettings();
  const account = useAccount();
  const { region, services } = local;
  const name = account.signedIn ? (account.name ?? local.name) : local.name;
  const lib = useLibrary();
  const lists = Object.keys(useCollections()).length;
  const entries = useMemo(() => Object.values(lib).sort((a, b) => b.at - a.at), [lib]);
  const profile = useMemo(() => buildProfile(entries), [entries]);
  const line = headline(profile);
  const recent = entries.filter((e) => e.watched).slice(0, 8);
  const country = REGIONS.find((r) => r.code === region)?.name ?? region;

  const recentlyWatched = (
    <section className="mt-24">
      <div className="flex items-baseline justify-between">
        <h2 className="text-3xl font-light tracking-tight">Recently watched</h2>
        <Link href="/library" className="text-[15px] text-white/60 underline decoration-white/25 underline-offset-4 hover:text-white">Open library</Link>
      </div>
      {recent.length === 0 ? (
        <p className="mt-8 max-w-[44ch] text-lg font-light text-white/55">Mark a film as watched and it will show up here with your verdict.</p>
      ) : (
        <div className="no-scrollbar -mx-2 mt-8 flex gap-5 overflow-x-auto px-2 pb-4 pt-2">
          {recent.map((e) => (
            <PosterCard key={e.film.id} film={e.film} note={ratingLabel(e) ?? undefined} />
          ))}
        </div>
      )}
    </section>
  );

  return (
    <main className="mx-auto min-h-[100dvh] max-w-[1280px] px-4 md:px-10 pb-32 pt-40 lg:px-16">
      <div className="flex flex-wrap items-center gap-8">
        <Avatar name={name} size={112} />
        <div>
          <h1 className="text-6xl font-extralight tracking-tight">{name?.trim() || "Your profile"}</h1>
          {account.signedIn && account.email && <p className="mt-2 text-base font-light text-white/50">{account.email}</p>}
          <p className="mt-3 text-lg font-light text-white/60">
            Watching from {country}
            {services.length ? `, on ${services.length} ${services.length === 1 ? "service" : "services"}` : ""}
          </p>
        </div>
        <div className="ml-auto flex flex-wrap gap-3">
          <Link href="/settings" className={btn}>Edit profile</Link>
          <Link href="/preferences" className={btn}>Preferences</Link>
          <Link href="/taste" className={btn}>Taste profile</Link>
          {account.signedIn && (
            <button type="button" onClick={account.signOut} className={btn}>
              Sign out
            </button>
          )}
        </div>
      </div>

      {account.signedIn && <OwnSocial />}

      {account.enabled && account.loaded && !account.signedIn && (
        <div className="mt-12 flex flex-wrap items-center justify-between gap-6 rounded-3xl bg-white/[0.05] p-8 ring-1 ring-white/10">
          <div>
            <p className="text-2xl font-light tracking-tight">Keep this on every device.</p>
            <p className="mt-2 max-w-[52ch] text-[15px] font-light text-white/60">Create a free account to save your library, lists and taste, and get picks that learn from what you love.</p>
          </div>
          <div className="flex gap-3">
            <Link href="/sign-up" className="rounded-full bg-white px-6 py-3 text-[15px] font-medium text-black">
              Create account
            </Link>
            <Link href="/sign-in" className={btn}>
              Sign in
            </Link>
          </div>
        </div>
      )}

      {line && <p className="mt-16 max-w-[24ch] text-balance text-5xl font-extralight leading-[1.08] tracking-tight text-white/90">{line}</p>}

      <dl className="mt-16 grid grid-cols-2 gap-x-10 gap-y-10 sm:grid-cols-5">
        {[
          ["Watched", profile.watched],
          ["Loved", profile.loved],
          ["Saved", profile.saved],
          ["Lists", lists],
          ["Reminders", entries.filter((e) => e.remind).length],
        ].map(([k, n]) => (
          <div key={k}>
            <dd className="text-6xl font-extralight tabular-nums leading-none">{n}</dd>
            <dt className="mt-3 text-base font-light text-white/55">{k}</dt>
          </div>
        ))}
      </dl>

      {account.signedIn ? <OwnShelf fallback={recentlyWatched} /> : recentlyWatched}
    </main>
  );
}
