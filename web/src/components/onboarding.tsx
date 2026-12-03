"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check } from "@phosphor-icons/react";
import { REGIONS, type Film, type MoodKey, type Provider } from "@/lib/types";
import { settings, usePreferences, useSettings } from "@/lib/settings";
import { ERAS } from "@/lib/preferences";
import { library, useLibrary } from "@/lib/library";
import { useAccount } from "@/lib/account";
import { loadPreferenceOptions, loadProviders } from "@/app/actions";
import { Reel } from "./pill-nav";
import { ProviderLogo } from "./provider-tile";
import { chip } from "./preferences-view";

const ease = [0.16, 1, 0.3, 1] as const;

const next = "rounded-full bg-white px-8 py-3.5 text-[15px] font-medium text-black transition-transform active:scale-[0.98]";
const ghost = "rounded-full px-8 py-3.5 text-[15px] text-white/75 ring-1 ring-white/20 transition-colors hover:bg-white/10";

export function Onboarding({ films }: { films: { film: Film; moods: MoodKey[] }[] }) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [step, setStep] = useState(0);
  const { region, services } = useSettings();
  const lib = useLibrary();
  const account = useAccount();
  // A last step offers an account to anyone who is not signed in (and only where accounts exist at all).
  const signedOut = account.enabled && account.loaded && !account.signedIn;
  // Loving films is saved to an account, so a signed-out visitor is not asked to pick films; they are offered the account instead.
  const kinds = [0, 1, ...(signedOut ? [] : [2]), 3, ...(signedOut ? [4] : [])];
  const steps = kinds.length;
  const kind = kinds[Math.min(step, steps - 1)];
  const last = step === steps - 1;
  const prefs = usePreferences();
  const [genres, setGenres] = useState<string[]>([]);
  const [providers, setProviders] = useState<{ region: string; items: Provider[] } | null>(null);

  useEffect(() => {
    let live = true;
    loadProviders(region).then((items) => live && setProviders({ region, items }));
    return () => {
      live = false;
    };
  }, [region]);

  useEffect(() => {
    loadPreferenceOptions().then((o) => setGenres(o.genres));
  }, []);

  const finish = (to = "/") => {
    settings.finishOnboarding();
    router.push(to);
  };
  const items = providers?.region === region ? providers.items : null;
  const lovedCount = films.filter(({ film }) => lib[film.id]?.rating === "love").length;

  const heading = [
    ["Where are you watching from?", "We use this to show what you can stream, rent or buy near you."],
    ["Which services do you have?", "Pick any that apply. You can change this later in My services."],
    ["Pick a few films you love.", "Three or more is plenty. This is how your first recommendations get a taste."],
    ["What should we skip?", "Tap anything you would rather not see, and pick how far back films may go. You can change this any time in Your taste."],
    ["Keep your picks.", "Create a free account to keep your library, lists and taste on every device, and get recommendations that keep learning from what you love."],
  ][kind];

  return (
    <div className="mx-auto flex min-h-[100dvh] max-w-[1280px] flex-col px-4 md:px-10 py-10 lg:px-16">
      <header className="flex items-center justify-between">
        <Link href="/" aria-label="Rolling Now home" className="grid size-12 place-items-center rounded-full bg-black/40 text-white ring-1 ring-white/10">
          <Reel className="size-6" />
        </Link>
        <div className="flex items-center gap-8">
          <p className="text-sm tabular-nums text-white/55" aria-live="polite">
            Step {step + 1} of {steps}
          </p>
          <button type="button" onClick={() => finish()} className="text-[15px] text-white/60 underline decoration-white/25 underline-offset-4 hover:text-white">
            Skip for now
          </button>
        </div>
      </header>

      <AnimatePresence mode="wait" initial={false}>
        <motion.main
          key={step}
          initial={reduce ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.45, ease }}
          className="flex-1 pb-10 pt-20"
        >
          <h1 className="max-w-[18ch] text-balance text-6xl font-extralight leading-[1.04] tracking-tight lg:text-7xl">{heading[0]}</h1>
          <p className="mt-5 max-w-[52ch] text-xl font-light leading-relaxed text-white/65">{heading[1]}</p>

          <div className="mt-14">
            {kind === 0 && (
              <div role="radiogroup" aria-label="Country" className="flex flex-wrap gap-3">
                {REGIONS.map((r) => (
                  <button
                    key={r.code}
                    type="button"
                    role="radio"
                    aria-checked={r.code === region}
                    onClick={() => r.code !== region && settings.setRegion(r.code)}
                    className={`rounded-full px-8 py-4 text-lg ring-1 transition-colors ${r.code === region ? "bg-white text-black ring-white" : "text-white/85 ring-white/20 hover:bg-white/10"}`}
                  >
                    {r.name}
                  </button>
                ))}
              </div>
            )}

            {kind === 1 &&
              (items ? (
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
                  {items.slice(0, 18).map((p) => {
                    const on = services.includes(p.id);
                    return (
                      <li key={p.id}>
                        <button type="button" aria-pressed={on} onClick={() => settings.toggleService(p.id)} className={`flex w-full items-center gap-4 rounded-2xl p-3 pr-5 text-left ring-1 transition-colors ${on ? "bg-white/[0.12] ring-white/60" : "bg-white/[0.04] ring-white/10 hover:bg-white/[0.08]"}`}>
                          <ProviderLogo p={p} />
                          <span className="min-w-0 flex-1 truncate text-[15px] text-white/90">{p.name}</span>
                          {on && <Check size={18} weight="bold" />}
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
              ))}

            {kind === 4 && (
              <div className="flex max-w-[520px] flex-col gap-3">
                <button type="button" onClick={() => finish("/sign-up")} className="rounded-full bg-white px-8 py-4 text-lg font-medium text-black transition-transform active:scale-[0.99]">
                  Create an account
                </button>
                <button type="button" onClick={() => finish("/sign-in")} className="rounded-full px-8 py-4 text-lg text-white/85 ring-1 ring-white/20 transition-colors hover:bg-white/10">
                  I already have an account
                </button>
                <p className="mt-3 text-sm font-light text-white/50">Your country, services and picks stay in this browser until you do, and move into your account when you sign up.</p>
              </div>
            )}

            {kind === 3 && (
              <div className="flex flex-col gap-10">
                <div className="flex flex-wrap gap-2">
                  {genres.map((g) => {
                    const on = prefs.avoidGenres.includes(g);
                    return (
                      <button key={g} type="button" aria-pressed={on} onClick={() => settings.setPrefs({ avoidGenres: on ? prefs.avoidGenres.filter((x) => x !== g) : [...prefs.avoidGenres, g], likeGenres: prefs.likeGenres.filter((x) => x !== g) })} className={chip(on, "avoid")}>
                        {g}
                      </button>
                    );
                  })}
                </div>
                <div role="radiogroup" aria-label="Era" className="flex flex-wrap gap-2">
                  {ERAS.map((e) => (
                    <button key={e.label} type="button" role="radio" aria-checked={e.value === prefs.yearMin} onClick={() => settings.setPrefs({ yearMin: e.value })} className={chip(e.value === prefs.yearMin)}>
                      {e.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {kind === 2 && (
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-x-5 gap-y-8">
                {films.map(({ film, moods }) => {
                  const on = lib[film.id]?.rating === "love";
                  return (
                    <li key={film.id}>
                      <button type="button" aria-pressed={on} aria-label={film.title} onClick={() => library.rate(film, "love", { moods })} className="group block w-full text-left">
                        <span className={`relative block aspect-[2/3] overflow-hidden rounded-[14px] bg-surface transition-shadow ${on ? "ring-4 ring-white" : "ring-1 ring-white/10 group-hover:ring-2 group-hover:ring-white/70"}`}>
                          {film.poster && <Image src={film.poster} alt="" fill sizes="180px" className={`object-cover object-top transition-opacity ${on ? "" : "opacity-85 group-hover:opacity-100"}`} />}
                          {on && (
                            <span className="absolute right-2.5 top-2.5 grid size-8 place-items-center rounded-full bg-white text-black">
                              <Check size={16} weight="bold" />
                            </span>
                          )}
                        </span>
                        <span className="mt-3 block truncate text-[15px] text-white/90">{film.title}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </motion.main>
      </AnimatePresence>

      <footer className="flex items-center justify-between border-t border-white/10 pt-8">
        {step > 0 ? (
          <button type="button" onClick={() => setStep(step - 1)} className={ghost}>
            Back
          </button>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-6">
          {kind === 2 && <p className="text-sm tabular-nums text-white/55">{lovedCount} chosen</p>}
          <button type="button" onClick={() => (last ? finish() : setStep(step + 1))} className={next}>
            {last ? (kind === 4 ? "Maybe later" : "Start browsing") : kind === 1 && services.length === 0 ? "Skip this step" : "Continue"}
          </button>
        </div>
      </footer>
    </div>
  );
}
