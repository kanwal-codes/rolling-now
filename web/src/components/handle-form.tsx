"use client";

import { useEffect, useRef, useState } from "react";
import { checkHandle, saveSocial } from "@/app/social-actions";
import { HANDLE } from "@/lib/social-types";
import { primary } from "./social";

/** Picking (or changing) a handle, and optionally a bio. Whether the handle is free is checked as it is typed. */
export function HandleForm({ current = "", bio, cta = "Continue", onSaved }: { current?: string; bio?: string; cta?: string; onSaved: () => void }) {
  const [handle, setHandle] = useState(current);
  const [about, setAbout] = useState(bio ?? "");
  const [checked, setChecked] = useState<{ handle: string; available: boolean; reason: string | null } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const asked = useRef("");
  const same = !!current && handle.toLowerCase() === current.toLowerCase(); // your own handle, perhaps with new capitals

  useEffect(() => {
    asked.current = handle;
    if (same || !HANDLE.test(handle)) return;
    const t = setTimeout(async () => {
      const res = await checkHandle(handle);
      if (res.ok && asked.current === handle) setChecked({ handle, ...res.data });
    }, 300);
    return () => clearTimeout(t);
  }, [handle, same]);

  const verdict = checked?.handle === handle ? checked : null;
  const free = same || !!verdict?.available;
  const note = !handle ? "3 to 20 letters, numbers or underscores." : !HANDLE.test(handle) ? "A handle is 3 to 20 letters, numbers or underscores." : same ? "This is your handle." : !verdict ? "Checking…" : verdict.available ? `@${handle} is free.` : (verdict.reason ?? "That handle is taken.");

  return (
    <form
      className="flex w-full flex-col gap-4 text-left"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!free || busy) return;
        setBusy(true);
        const res = await saveSocial({ handle, ...(bio === undefined ? {} : { bio: about }) });
        setBusy(false);
        if (res.ok) onSaved();
        else setError(res.message || "That did not save. Try again");
      }}
    >
      <label className="flex h-14 items-center gap-1 rounded-full bg-white/[0.08] px-6 ring-1 ring-white/15 focus-within:ring-2 focus-within:ring-white/70">
        <span aria-hidden="true" className="text-lg text-white/45">@</span>
        <span className="sr-only">Handle</span>
        <input
          value={handle}
          onChange={(e) => {
            setHandle(e.target.value.replace(/^@/, "").trim());
            setError("");
          }}
          maxLength={20}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="your_handle"
          className="min-w-0 flex-1 bg-transparent text-lg outline-none placeholder:text-white/35"
        />
      </label>
      <p role="status" className="px-6 text-[13px] font-light text-white/60">{error || note}</p>
      {bio !== undefined && (
        <label className="flex flex-col gap-2">
          <span className="text-[13px] text-white/60">Bio</span>
          <textarea value={about} onChange={(e) => setAbout(e.target.value)} maxLength={160} rows={3} placeholder="A line about what you like to watch" className="resize-none rounded-[20px] bg-white/[0.08] px-5 py-4 text-[15px] outline-none ring-1 ring-white/15 placeholder:text-white/35 focus:ring-2 focus:ring-white/70" />
        </label>
      )}
      <button type="submit" disabled={!free || busy} className={`${primary} !h-[52px]`}>
        {cta}
      </button>
    </form>
  );
}
