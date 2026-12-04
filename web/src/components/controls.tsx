"use client";

/** An on/off switch. The visible track is 52 by 32 inside a 44 high target. */
export function Switch({ on, label, onChange, disabled }: { on: boolean; label: string; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} className="grid h-11 shrink-0 place-items-center rounded-full disabled:opacity-40">
      <span className={`relative block h-8 w-[52px] rounded-full transition-colors ${on ? "bg-white" : "bg-white/15"}`}>
        <span className={`absolute top-1 size-6 rounded-full transition-[left] duration-200 ${on ? "left-6 bg-ground" : "left-1 bg-white/80"}`} />
      </span>
    </button>
  );
}

/** One choice among a few, side by side. */
export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string; note?: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 rounded-full bg-white/[0.08] p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`min-h-11 flex-1 whitespace-nowrap rounded-full px-3 text-[15px] transition-colors ${value === o.value ? "bg-white font-medium text-black" : "text-white/80 hover:bg-white/10"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** The pill used for filters: white once chosen. */
export const chip = (on: boolean) =>
  `flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-[18px] text-[15px] transition-colors ${on ? "bg-white font-medium text-black" : "bg-white/10 text-white hover:bg-white/15"}`;

/** One of the square-ish actions under a film on phones: an icon over a word, white once it is on. */
export const tile = (on: boolean) =>
  `flex h-[68px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-[20px] px-1 text-[13px] leading-4 backdrop-blur-md transition-colors ${on ? "bg-white font-medium text-black" : "bg-white/10 text-white hover:bg-white/15"}`;
