"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { REGIONS } from "@/lib/types";
import { settings, useSettings } from "@/lib/settings";
import { library } from "@/lib/library";
import { collections } from "@/lib/collections";
import { ConfirmDialog } from "./confirm-dialog";
import { Reveal } from "./reveal";
import { AccountRows } from "./account-section";
import { useAccount } from "@/lib/account";

const KEYS = ["rolling-now.settings", "rolling-now.library", "rolling-now.collections"];

function Section({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <Reveal as="section" id={id} className="border-t border-white/10 py-12">
      <h2 className="reveal-item mb-8 text-3xl font-light tracking-tight">{title}</h2>
      <div className="reveal-item flex flex-col gap-8" style={{ ["--i" as string]: 1 }}>{children}</div>
    </Reveal>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-10 gap-y-3">
      <div className="max-w-[44ch]">
        <p className="text-lg text-white/90">{label}</p>
        {hint && <p className="mt-1 text-[15px] font-light leading-relaxed text-white/50">{hint}</p>}
      </div>
      <div>{children}</div>
    </div>
  );
}

function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className={`relative h-8 w-14 rounded-full transition-colors ${on ? "bg-white" : "bg-white/15"}`}>
      <span className={`absolute top-1 size-6 rounded-full transition-all duration-200 ${on ? "left-7 bg-black" : "left-1 bg-white"}`} />
    </button>
  );
}

const btn = "rounded-full px-6 py-2.5 text-[15px] text-white/85 ring-1 ring-white/20 transition-colors hover:bg-white/10";

export function SettingsView() {
  const s = useSettings();
  const account = useAccount();
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState("");
  const [confirm, setConfirm] = useState(false);

  const exportData = () => {
    const data = Object.fromEntries(KEYS.map((k) => [k, JSON.parse(localStorage.getItem(k) ?? "{}")]));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    a.download = `rolling-now-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importData = async (f: File) => {
    try {
      const data = JSON.parse(await f.text()) as Record<string, unknown>;
      const keys = KEYS.filter((k) => data[k] && typeof data[k] === "object" && !Array.isArray(data[k]));
      if (!keys.length) throw new Error("empty");
      keys.forEach((k) => localStorage.setItem(k, JSON.stringify(data[k])));
      location.reload();
    } catch {
      setNote("That file is not a Rolling Now export.");
    }
  };

  const wipe = () => {
    library.reset();
    collections.reset();
    settings.reset();
    router.push("/welcome");
  };

  return (
    <main className="mx-auto min-h-[100dvh] max-w-[860px] px-4 md:px-10 pb-32 pt-40">
      <h1 className="text-6xl font-extralight tracking-tight">Settings</h1>

      <div className="mt-14">
        {account.enabled && (
          <Section title="Account">
            <AccountRows Row={Row} />
          </Section>
        )}

        <Section title="Profile">
          <Row label="Display name" hint="Shown in your menu and on your profile. It is not shared when you share your taste.">
            <input
              aria-label="Display name"
              value={s.name ?? ""}
              maxLength={30}
              onChange={(e) => settings.set({ name: e.target.value })}
              placeholder="Your name"
              className="w-[260px] rounded-full bg-white/[0.08] px-5 py-3 text-[15px] ring-1 ring-white/15 outline-none placeholder:text-white/40 focus:ring-2 focus:ring-white/70"
            />
          </Row>
        </Section>

        <Section title="Where you watch">
          <Row label="Country" hint="Decides which services and prices you see. Changing it clears your selected services.">
            <div className="flex flex-wrap justify-end gap-2" role="radiogroup" aria-label="Country">
              {REGIONS.map((r) => (
                <button key={r.code} type="button" role="radio" aria-checked={r.code === s.region} onClick={() => r.code !== s.region && settings.setRegion(r.code)} className={`rounded-full px-5 py-2.5 text-[15px] ring-1 transition-colors ${r.code === s.region ? "bg-white text-black ring-white" : "text-white/85 ring-white/20 hover:bg-white/10"}`}>
                  {r.name}
                </button>
              ))}
            </div>
          </Row>
          <Row label="Streaming services" hint={s.services.length ? `${s.services.length} selected.` : "None selected yet."}>
            <Link href="/services" className={btn}>Manage services</Link>
          </Row>
        </Section>

        <Section title="Preferences">
          <Row label="Likes and dislikes" hint="Genres to skip, favourite actors, countries, era and length. Shapes your picks and Ask straight away.">
            <Link href="/preferences" className={btn}>Edit preferences</Link>
          </Row>
        </Section>

        <Section title="Display">
          <Row label="Reduce motion" hint="Turns off the dive into a film, the crossfades and other movement. Your system setting is respected either way.">
            <Switch on={!!s.reduceMotion} label="Reduce motion" onChange={(v) => settings.set({ reduceMotion: v })} />
          </Row>
          <Row label="Auto-advance the featured film" hint="The big picture on Discover moves to the next pick every few seconds.">
            <Switch on={!s.noAutoplay} label="Auto-advance the featured film" onChange={(v) => settings.set({ noAutoplay: !v })} />
          </Row>
          <Row label="Welcome tour" hint="Go through country, services and favourite films again.">
            <Link href="/welcome" className={btn}>Run again</Link>
          </Row>
        </Section>

        <Section title="Your data">
          <p className="max-w-[60ch] text-[15px] font-light leading-relaxed text-white/55">
            {account.signedIn
              ? "Your library, lists, reminders and settings are saved to your account, and kept on this device too. Export downloads a copy of what is on this device."
              : "You are not signed in, so your library, lists, reminders and settings live in this browser only and nothing is sent to a server. Create an account to keep them on every device."}
          </p>
          <Row label="Export" hint="Downloads a JSON file.">
            <button type="button" onClick={exportData} className={btn}>Download my data</button>
          </Row>
          <Row label="Import" hint="Replaces matching data in this browser with the file.">
            <input ref={file} type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && importData(e.target.files[0])} />
            <button type="button" onClick={() => file.current?.click()} className={btn}>Choose a file</button>
          </Row>
          {note && <p role="status" className="text-[15px] text-white/70">{note}</p>}
          <Row label="Delete everything" hint="Clears your library, lists, reminders and settings from this browser. This cannot be undone.">
            <button type="button" onClick={() => setConfirm(true)} className={btn}>Delete my data</button>
            <ConfirmDialog open={confirm} title="Delete everything?" body="Your library, lists, reminders and settings will be cleared from this browser. This cannot be undone." confirm="Delete" onConfirm={wipe} onCancel={() => setConfirm(false)} />
          </Row>
        </Section>

        <Section id="about" title="About">
          <p className="max-w-[60ch] text-[15px] font-light leading-relaxed text-white/60">
            Rolling Now helps you decide what to watch. Film data is from TMDB, and streaming availability is from JustWatch through TMDB. This product is not endorsed or certified by TMDB.
          </p>
        </Section>
      </div>
    </main>
  );
}
