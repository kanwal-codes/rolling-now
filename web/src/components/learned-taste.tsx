"use client";

import { useEffect, useState } from "react";
import { X } from "@phosphor-icons/react";
import { useAccount } from "@/lib/account";
import { loadLearned, setLearnedMuted, type Learned, type LearnedItem } from "@/app/sync-actions";

const GROUPS: { ns: "genres" | "moods" | "languages" | "decades" | "people"; title: string }[] = [
  { ns: "genres", title: "Genres" },
  { ns: "moods", title: "Moods" },
  { ns: "people", title: "Directors and cast" },
  { ns: "languages", title: "Languages" },
  { ns: "decades", title: "Eras" },
];

const label = (ns: string, name: string) => (ns === "languages" ? ({ hi: "Hindi", en: "English" } as Record<string, string>)[name] ?? name : ns === "moods" ? name.charAt(0).toUpperCase() + name.slice(1) : name);

/** What we have worked out from what you loved, saved and rated, with a way to tell us it is wrong. Ignoring one removes it from your picks straight away. */
export function LearnedTaste() {
  const account = useAccount();
  const [data, setData] = useState<Learned | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!account.signedIn) return;
    loadLearned().then((d) => (d ? setData(d) : setFailed(true)));
  }, [account.signedIn]);

  if (!account.loaded || !account.signedIn) return null;

  const change = async (key: string, muted: boolean) => {
    if (!data) return;
    setData({ ...data, muted: muted ? [...data.muted, key] : data.muted.filter((k) => k !== key) }); // shown at once, undone if it did not save
    if (!(await setLearnedMuted(key, muted))) loadLearned().then((d) => d && setData(d));
  };

  const shown = (items: LearnedItem[]) => items.filter((i) => !data?.muted.includes(i.key));
  const leaning = (i: LearnedItem) => (i.affinity >= 0.58 ? "likes" : i.affinity <= 0.42 ? "avoids" : "mixed");

  return (
    <section id="learned" className="scroll-mt-24 border-t border-white/10 py-10">
      <h2 className="text-2xl font-light tracking-tight">What we have learned</h2>
      <p className="mt-2 max-w-[56ch] text-[15px] font-light leading-relaxed text-white/55">
        Worked out from what you loved, saved, watched and rated. Ignore anything that is not right and it stops shaping your picks.
      </p>

      {failed ? (
        <p className="mt-6 text-[15px] text-white/60">Could not load this just now. Try again in a moment.</p>
      ) : !data ? (
        <p className="mt-6 text-[15px] text-white/60">Loading.</p>
      ) : (
        <div className="mt-8 flex flex-col gap-8">
          {!data.unlocked && (
            <p className="max-w-[56ch] text-[15px] font-light leading-relaxed text-white/70">
              Still early: love or save {Math.max(1, 5 - data.positiveSignals)} more {5 - data.positiveSignals === 1 ? "film" : "films"} and your picks start to fit you. This is what we have so far.
            </p>
          )}
          {GROUPS.map((g) => {
            const items = shown(data[g.ns]);
            return items.length ? (
              <div key={g.ns}>
                <h3 className="text-sm font-normal text-white/50">{g.title}</h3>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {items.map((i) => (
                    <li key={i.key} className="flex items-center gap-1 rounded-full py-1.5 pl-5 pr-2 text-[15px] ring-1 ring-white/20">
                      <span className={leaning(i) === "avoids" ? "text-white/60 line-through" : "text-white/90"}>{label(g.ns, i.name)}</span>
                      <span className="ml-1 text-sm font-light text-white/45">{leaning(i)}</span>
                      <button type="button" aria-label={`Ignore ${label(g.ns, i.name)}`} title="Ignore this" onClick={() => change(i.key, true)} className="ml-1 grid size-7 place-items-center rounded-full text-white/55 hover:bg-white/10 hover:text-white">
                        <X size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null;
          })}
          {GROUPS.every((g) => shown(data[g.ns]).length === 0) && data.muted.length === 0 && (
            <p className="text-[15px] font-light text-white/60">Nothing yet. React to a few films and it shows up here.</p>
          )}
          {data.muted.length > 0 && (
            <div>
              <h3 className="text-sm font-normal text-white/50">Ignored</h3>
              <ul className="mt-3 flex flex-wrap gap-2">
                {data.muted.map((key) => {
                  const ns = key.slice(0, key.indexOf(":"));
                  return (
                    <li key={key}>
                      <button type="button" onClick={() => change(key, false)} className="rounded-full px-5 py-2 text-[15px] text-white/60 ring-1 ring-white/15 hover:bg-white/10 hover:text-white">
                        <span className="line-through">{label(ns, key.slice(ns.length + 1))}</span>
                        <span className="ml-2 text-sm">Use again</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
