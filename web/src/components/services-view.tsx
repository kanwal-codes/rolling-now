"use client";

import { useEffect, useState } from "react";
import { Check } from "@phosphor-icons/react";
import { REGIONS, type Provider } from "@/lib/types";
import { settings, useSettings } from "@/lib/settings";
import { loadProviders } from "@/app/actions";
import { ProviderLogo } from "./provider-tile";

export function ServicesView() {
  const { region, services } = useSettings();
  const [list, setList] = useState<{ region: string; items: Provider[] } | null>(null);

  useEffect(() => {
    let live = true;
    loadProviders(region).then((items) => live && setList({ region, items }));
    return () => {
      live = false;
    };
  }, [region]);

  const items = list?.region === region ? list.items : null;

  return (
    <main className="mx-auto min-h-[100dvh] max-w-[1280px] px-4 md:px-10 pb-32 pt-40 lg:px-16">
      <h1 className="text-6xl font-extralight tracking-tight">My services</h1>
      <p className="mt-5 max-w-[56ch] text-xl font-light leading-relaxed text-white/70">
        Tell us where you watch. Film pages will show what you can stream right now, and Search can limit itself to your services.
      </p>

      <section className="mt-16">
        <h2 className="mb-5 text-sm font-normal text-white/60">Country</h2>
        <div role="radiogroup" aria-label="Country" className="flex flex-wrap gap-2">
          {REGIONS.map((r) => (
            <button
              key={r.code}
              type="button"
              role="radio"
              aria-checked={r.code === region}
              onClick={() => r.code !== region && settings.setRegion(r.code)}
              className={`rounded-full px-6 py-3 text-[15px] ring-1 transition-colors ${
                r.code === region ? "bg-white text-black ring-white" : "text-white/85 ring-white/20 hover:bg-white/10"
              }`}
            >
              {r.name}
            </button>
          ))}
        </div>
      </section>

      <section className="mt-16">
        <div className="mb-5 flex items-baseline justify-between">
          <h2 className="text-sm font-normal text-white/60">Streaming services {services.length ? `· ${services.length} selected` : ""}</h2>
          {services.length > 0 && (
            <button type="button" onClick={settings.clear} className="text-sm text-white/60 underline decoration-white/25 underline-offset-4 hover:text-white">
              Clear
            </button>
          )}
        </div>

        {items ? (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
            {items.map((p) => {
              const on = services.includes(p.id);
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => settings.toggleService(p.id)}
                    className={`flex w-full items-center gap-4 rounded-2xl p-3 pr-5 text-left ring-1 transition-colors ${
                      on ? "bg-white/[0.12] ring-white/60" : "bg-white/[0.04] ring-white/10 hover:bg-white/[0.08]"
                    }`}
                  >
                    <ProviderLogo p={p} />
                    <span className="min-w-0 flex-1 truncate text-[15px] text-white/90">{p.name}</span>
                    {on && <Check size={18} weight="bold" className="shrink-0" />}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
            {Array.from({ length: 12 }, (_, i) => (
              <div key={i} className="h-[68px] animate-pulse rounded-2xl bg-white/[0.05]" />
            ))}
          </div>
        )}
      </section>

      <p className="mt-16 text-sm font-light text-white/40">
        Streaming availability data is provided by JustWatch through TMDB. Your choices stay in this browser.
      </p>
    </main>
  );
}
