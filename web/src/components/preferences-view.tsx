"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { MagnifyingGlass, X } from "@phosphor-icons/react";
import { settings, usePreferences, useSettings } from "@/lib/settings";
import { ERAS, LENGTHS, RATINGS, hasPreferences } from "@/lib/preferences";
import { LearnedTaste } from "./learned-taste";
import { loadPreferenceOptions, searchPeople, type PersonHit } from "@/app/actions";

const LANGUAGES = [
  { code: "en", name: "English" },
  { code: "hi", name: "Hindi" },
];

export const chip = (on: boolean, tone: "like" | "avoid" = "like") =>
  `rounded-full px-5 py-2.5 text-[15px] ring-1 transition-colors ${on ? (tone === "avoid" ? "bg-white/[0.12] text-white/60 line-through ring-white/30" : "bg-white text-black ring-white") : "text-white/85 ring-white/20 hover:bg-white/10"}`;

const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

function Block({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="border-t border-white/10 py-10">
      <h2 className="text-2xl font-light tracking-tight">{title}</h2>
      {hint && <p className="mt-2 max-w-[56ch] text-[15px] font-light leading-relaxed text-white/55">{hint}</p>}
      <div className="mt-6">{children}</div>
    </section>
  );
}

function Pick<T extends string | number | null>({ label, options, value, onChange }: { label: string; options: { label: string; value: T }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button key={o.label} type="button" role="radio" aria-checked={o.value === value} onClick={() => onChange(o.value)} className={chip(o.value === value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Search for an actor or director and add them to the favourites. */
function PeoplePicker({ taken, onAdd }: { taken: number[]; onAdd: (p: PersonHit) => void }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<PersonHit[]>([]);
  const latest = useRef("");

  useEffect(() => {
    latest.current = q;
    if (q.trim().length < 2) return;
    const t = setTimeout(() => {
      searchPeople(q).then((r) => latest.current === q && setHits(r));
    }, 220);
    return () => clearTimeout(t);
  }, [q]);

  const shown = q.trim().length < 2 ? [] : hits.filter((h) => !taken.includes(h.id));
  return (
    <div className="max-w-[460px]">
      <div className="relative">
        <MagnifyingGlass size={18} className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-white/45" />
        <input
          aria-label="Search actors and directors"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search an actor or director"
          className="w-full rounded-full bg-white/[0.08] py-3 pl-12 pr-5 text-[15px] ring-1 ring-white/15 outline-none placeholder:text-white/40 focus:ring-2 focus:ring-white/70"
        />
      </div>
      {shown.length > 0 && (
        <ul className="mt-2 overflow-hidden rounded-2xl bg-white/[0.05] ring-1 ring-white/10">
          {shown.map((h) => (
            <li key={h.id}>
              <button
                type="button"
                onClick={() => {
                  onAdd(h);
                  setQ("");
                  setHits([]);
                }}
                className="flex w-full items-baseline justify-between gap-4 px-5 py-3 text-left hover:bg-white/10"
              >
                <span className="text-[15px] text-white/90">{h.name}</span>
                {h.known && <span className="text-sm text-white/45">{h.known}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function PreferencesView() {
  const p = usePreferences();
  const { languages, services } = useSettings();
  const [options, setOptions] = useState<{ genres: string[]; countries: { name: string; films: number }[] } | null>(null);

  useEffect(() => {
    let live = true;
    loadPreferenceOptions().then((o) => live && setOptions(o));
    return () => {
      live = false;
    };
  }, []);

  // A genre is either loved or skipped, never both: picking one clears the other.
  const avoid = (g: string) => settings.setPrefs({ avoidGenres: toggle(p.avoidGenres, g), likeGenres: p.likeGenres.filter((x) => x !== g) });
  const like = (g: string) => settings.setPrefs({ likeGenres: toggle(p.likeGenres, g), avoidGenres: p.avoidGenres.filter((x) => x !== g) });

  return (
    <main className="mx-auto min-h-[100dvh] max-w-[860px] px-4 md:px-10 pb-32 pt-40">
      <h1 className="text-6xl font-extralight tracking-tight">Preferences</h1>
      <p className="mt-5 max-w-[56ch] text-xl font-light leading-relaxed text-white/70">
        Tell us what you like and what to leave out. It shapes Made for you, Ask and your home rows straight away, next to what we learn as you rate films.
      </p>
      {hasPreferences(p) && (
        <button type="button" onClick={() => settings.clearPrefs()} className="mt-6 text-[15px] text-white/60 underline decoration-white/25 underline-offset-4 hover:text-white">
          Reset everything below
        </button>
      )}

      <div className="mt-12">
        <Block title="Skip these" hint="Never shown in your picks, unless you ask for one by name. Anime sits under Animation.">
          <div className="flex flex-wrap gap-2">
            {(options?.genres ?? []).map((g) => (
              <button key={g} type="button" aria-pressed={p.avoidGenres.includes(g)} onClick={() => avoid(g)} className={chip(p.avoidGenres.includes(g), "avoid")}>
                {g}
              </button>
            ))}
            {!options && <span className="text-[15px] text-white/45">Loading genres…</span>}
          </div>
        </Block>

        <Block title="More of these" hint="Genres you want to see more of.">
          <div className="flex flex-wrap gap-2">
            {(options?.genres ?? []).filter((g) => !p.avoidGenres.includes(g)).map((g) => (
              <button key={g} type="button" aria-pressed={p.likeGenres.includes(g)} onClick={() => like(g)} className={chip(p.likeGenres.includes(g))}>
                {g}
              </button>
            ))}
          </div>
        </Block>

        <Block title="Favourite actors and directors" hint="Films with them get a boost, and they get their own row on the home page.">
          {p.likePeople.length > 0 && (
            <ul className="mb-5 flex flex-wrap gap-2">
              {p.likePeople.map((x) => (
                <li key={x.id}>
                  <button type="button" onClick={() => settings.setPrefs({ likePeople: p.likePeople.filter((y) => y.id !== x.id) })} aria-label={`Remove ${x.name}`} className="flex items-center gap-2 rounded-full bg-white py-2.5 pl-5 pr-4 text-[15px] text-black">
                    {x.name}
                    <X size={14} weight="bold" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {p.likePeople.length < 12 ? <PeoplePicker taken={p.likePeople.map((x) => x.id)} onAdd={(h) => settings.setPrefs({ likePeople: [...p.likePeople, { id: h.id, name: h.name }] })} /> : <p className="text-[15px] text-white/50">That is the limit of 12. Remove someone to add another.</p>}
        </Block>

        <Block title="Era" hint="Leave out older films. Say so in Ask (“something from the 60s”) and it will still find them.">
          <Pick label="Era" options={ERAS} value={p.yearMin} onChange={(v) => settings.setPrefs({ yearMin: v })} />
        </Block>

        <Block title="Languages" hint="Films in these languages come first. None selected means all.">
          <div className="flex flex-wrap gap-2">
            {LANGUAGES.map((l) => (
              <button key={l.code} type="button" aria-pressed={(languages ?? []).includes(l.code)} onClick={() => settings.set({ languages: toggle(languages ?? [], l.code) })} className={chip((languages ?? []).includes(l.code))}>
                {l.name}
              </button>
            ))}
          </div>
        </Block>

        <Block title="Countries" hint="Where the films you like come from.">
          <div className="flex flex-wrap gap-2">
            {(options?.countries ?? []).map((c) => (
              <button key={c.name} type="button" aria-pressed={p.likeCountries.includes(c.name)} onClick={() => settings.setPrefs({ likeCountries: toggle(p.likeCountries, c.name) })} className={chip(p.likeCountries.includes(c.name))}>
                {c.name}
              </button>
            ))}
          </div>
        </Block>

        <Block title="Good to know" hint="Limits that apply to every pick.">
          <div className="flex flex-col gap-6">
            <Pick label="Rating" options={RATINGS} value={p.certificationMax} onChange={(v) => settings.setPrefs({ certificationMax: v })} />
            <Pick label="Length" options={LENGTHS} value={p.runtimeMax} onChange={(v) => settings.setPrefs({ runtimeMax: v })} />
            <button type="button" role="switch" aria-checked={p.onlyMyServices} onClick={() => settings.setPrefs({ onlyMyServices: !p.onlyMyServices })} className="flex items-center gap-4 text-left">
              <span className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${p.onlyMyServices ? "bg-white" : "bg-white/15"}`}>
                <span className={`absolute top-1 size-6 rounded-full transition-all duration-200 ${p.onlyMyServices ? "left-7 bg-black" : "left-1 bg-white"}`} />
              </span>
              <span>
                <span className="block text-lg text-white/90">Only films on my services</span>
                <span className="block text-[15px] font-light text-white/50">{services.length ? `Picks from the ${services.length} services you chose.` : "Choose your services first, under My services."}</span>
              </span>
            </button>
          </div>
        </Block>
        <LearnedTaste />
      </div>
    </main>
  );
}
