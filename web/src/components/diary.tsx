"use client";

import Image from "next/image";
import Link from "next/link";
import { Lock } from "@phosphor-icons/react";
import { monthName } from "@/lib/dates";
import { theirLabel } from "@/lib/library";
import type { DiaryEntry } from "@/lib/social-types";
import type { Visibility } from "@/lib/sync-types";
import type { Film } from "@/lib/types";
import { panel } from "./social";

/** A small poster beside a line of text. */
export function Thumb({ film }: { film: Film }) {
  return (
    <span className="relative block h-[72px] w-12 shrink-0 overflow-hidden rounded-[10px] bg-surface ring-1 ring-white/10">
      {film.poster && <Image src={film.poster} alt="" fill sizes="48px" className="object-cover" />}
    </span>
  );
}

/** Viewings by month, newest first: the day, the film and what was made of it. A lock marks what only you can see. */
export function Diary({ entries }: { entries: DiaryEntry[] }) {
  const months: { name: string; entries: DiaryEntry[] }[] = [];
  for (const e of entries) {
    const name = monthName(e.finishedAt);
    if (months.at(-1)?.name !== name) months.push({ name, entries: [] });
    months.at(-1)!.entries.push(e);
  }
  return (
    <div className="flex max-w-[640px] flex-col gap-5">
      {months.map((m) => (
        <div key={m.name}>
          <h3 className="mb-2 text-[13px] font-light text-white/55">{m.name}</h3>
          <ul className={`${panel} divide-y divide-white/[0.07]`}>
            {m.entries.map((e) => (
              <li key={`${e.film.id}:${e.finishedAt}`}>
                <Link href={`/film/${e.film.id}`} className="flex min-h-[84px] items-center gap-3.5 px-4 py-2 hover:bg-white/[0.04]">
                  <span className="w-7 shrink-0 text-center text-xl font-light tabular-nums text-white/55">{new Date(e.finishedAt).getDate()}</span>
                  <Thumb film={e.film} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base">{e.film.title}</span>
                    <span className="block text-[13px] font-light text-white/55">{theirLabel(e) ?? "Watched"}</span>
                  </span>
                  {e.private && <Lock size={16} role="img" aria-label="Only you can see this" className="shrink-0 text-white/55" />}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export const listNote = (count: number, visibility?: Visibility) => `${count} ${count === 1 ? "film" : "films"}${visibility ? `, ${visibility}` : ""}`;

/** A list in a sideways row: its first three posters, its name and a short note. */
export function ListTile({ name, films, note }: { name: string; films: Film[]; note: string }) {
  const shots = films.filter((f) => f.poster).slice(0, 3);
  return (
    <>
      <span className="flex h-[86px] gap-px overflow-hidden rounded-[14px] bg-surface ring-1 ring-white/10">
        {shots.map((f) => (
          <span key={f.id} className="relative flex-1">
            <Image src={f.poster!} alt="" fill sizes="80px" className="object-cover" />
          </span>
        ))}
      </span>
      <span className="mt-2 block truncate text-[15px]">{name}</span>
      <span className="block text-[13px] font-light text-white/55">{note}</span>
    </>
  );
}

export const listRow = "no-scrollbar -mx-1 flex gap-3 overflow-x-auto p-1";
export const listCell = "w-[173px] shrink-0 text-left";
