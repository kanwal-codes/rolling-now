import { ArrowUpRight } from "@phosphor-icons/react";
import { showtimesUrl } from "@/lib/showtimes";

/** "Showtimes near me": opens a search for the film (or for any film) at cinemas around the person, in a new tab. */
export function ShowtimesLink({ title, className = "", children = "Showtimes near me" }: { title?: string; className?: string; children?: string }) {
  return (
    <a href={showtimesUrl(title)} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1.5 text-[15px] text-white/70 underline decoration-white/25 underline-offset-4 transition-colors hover:text-white ${className}`}>
      {children}
      <ArrowUpRight size={14} />
    </a>
  );
}
