"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { VERDICTS, useLibrary } from "@/lib/library";
import { MOODS } from "@/lib/types";
import { buildProfile, decodeProfile, encodeProfile, headline } from "@/lib/taste";
import { Reel } from "./pill-nav";

function Bars({ title, rows }: { title: string; rows: { label: string; n: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <section>
      <h2 className="mb-6 text-2xl font-light tracking-tight">{title}</h2>
      <ul className="flex flex-col gap-4">
        {rows.map((r) => (
          <li key={r.label} className="grid grid-cols-[150px_1fr_28px] items-center gap-4">
            <span className="truncate text-base text-white/85">{r.label}</span>
            <span className="h-1.5 rounded-full bg-white" style={{ width: `${(r.n / max) * 100}%`, minWidth: 6 }} />
            <span className="text-right text-sm tabular-nums text-white/55">{r.n}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function TasteView() {
  const shared = useSearchParams().get("p");
  const lib = useLibrary();
  const [copied, setCopied] = useState(false);
  const mine = useMemo(() => buildProfile(Object.values(lib)), [lib]);
  const profile = shared ? decodeProfile(shared) : mine;
  const line = profile && headline(profile);

  const copy = async () => {
    const url = `${location.origin}/taste?p=${encodeProfile(mine)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      window.prompt("Copy this link", url);
    }
  };

  return (
    <main className="mx-auto min-h-[100dvh] max-w-[1280px] px-10 pb-32 pt-10 lg:px-16">
      <header className="flex items-center justify-between">
        <Link href="/" aria-label="Rolling Now home" className="grid size-12 place-items-center rounded-full bg-black/40 text-white ring-1 ring-white/10">
          <Reel className="size-6" />
        </Link>
        {!shared && (
          <button type="button" onClick={copy} disabled={!line} className="rounded-full bg-white px-7 py-3 text-[15px] font-medium text-black transition-transform active:scale-[0.98] disabled:opacity-30">
            {copied ? "Link copied" : "Copy share link"}
          </button>
        )}
      </header>

      {!profile || !line ? (
        <div className="pt-40">
          <h1 className="max-w-[18ch] text-6xl font-extralight leading-[1.05] tracking-tight">
            {shared ? "This link did not open." : "Your taste shows up here."}
          </h1>
          <p className="mt-6 max-w-[46ch] text-xl font-light text-white/60">
            {shared ? "It may have been cut off when it was shared." : "Love, save or give a verdict to a few films and this page will sum them up."}
          </p>
          <Link href="/" className="mt-10 inline-block rounded-full bg-white px-7 py-3 text-[15px] font-medium text-black">Browse films</Link>
        </div>
      ) : (
        <>
          <section className="mt-28 grid items-end gap-16 lg:grid-cols-[minmax(0,1fr)_auto]">
            <div>
              <p className="text-sm font-normal text-white/55">{shared ? "A shared taste profile" : "Your taste"}</p>
              <h1 className="mt-5 max-w-[16ch] text-balance text-7xl font-extralight leading-[1.02] tracking-tight lg:text-8xl">{line}</h1>
              <dl className="mt-12 flex gap-14">
                {[
                  ["Watched", profile.watched],
                  ["Loved", profile.loved],
                  ["Saved", profile.saved],
                ].map(([k, n]) => (
                  <div key={k}>
                    <dd className="text-5xl font-extralight tabular-nums">{n}</dd>
                    <dt className="mt-2 text-sm font-light text-white/55">{k}</dt>
                  </div>
                ))}
              </dl>
            </div>
            {profile.posters.length > 0 && (
              <div className="hidden gap-3 lg:flex" aria-hidden="true">
                {profile.posters.slice(0, 3).map((src, i) => (
                  <div key={src} className="relative aspect-[2/3] w-[150px] overflow-hidden rounded-[14px] bg-surface ring-1 ring-white/10" style={{ marginBottom: i * 28 }}>
                    <Image src={src} alt="" fill sizes="150px" className="object-cover object-top" />
                  </div>
                ))}
              </div>
            )}
          </section>

          <div className="mt-28 grid gap-20 md:grid-cols-2">
            <Bars title="Moods" rows={profile.moods.map((m) => ({ label: MOODS.find((x) => x.key === m.key)!.label, n: m.n }))} />
            <Bars title="Decades" rows={profile.decades.map((d) => ({ label: `${d.decade}s`, n: d.n }))} />
            {profile.directors.length > 0 && <Bars title="Directors" rows={profile.directors.map((d) => ({ label: d.name, n: d.n }))} />}
            {profile.verdicts.some(Boolean) && <Bars title="Verdicts" rows={VERDICTS.map((label, i) => ({ label, n: profile.verdicts[i] }))} />}
          </div>

          <p className="mt-24 text-sm font-light text-white/40">
            {shared ? "This page is built from the link itself. It is not tied to an account." : "The share link contains this summary and nothing else. Your lists and reminders stay private."}
          </p>
        </>
      )}
    </main>
  );
}
