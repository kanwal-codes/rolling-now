import Image from "next/image";
import type { Provider } from "@/lib/types";

// Provider logo from TMDB, or the initials when there is none (sample data).
export function ProviderLogo({ p, size = 44 }: { p: Provider; size?: number }) {
  return (
    <span className="relative grid shrink-0 place-items-center overflow-hidden rounded-[10px] bg-white/10 text-xs font-medium text-white/80" style={{ width: size, height: size }}>
      {p.logo ? <Image src={p.logo} alt="" fill sizes={`${size}px`} className="object-cover" /> : p.name.replace(/[^A-Za-z0-9+ ]/g, "").split(" ").map((w) => w[0]).join("").slice(0, 2)}
    </span>
  );
}
