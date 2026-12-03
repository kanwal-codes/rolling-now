import Link from "next/link";
import type { ReactNode } from "react";
import { Reel } from "./pill-nav";

const primary = "rounded-full bg-white px-7 py-3 text-[15px] font-medium text-black transition-transform active:scale-[0.98]";
const ghost = "rounded-full px-7 py-3 text-[15px] text-white/80 ring-1 ring-white/20 transition-colors hover:bg-white/10";

export function StatusPage({ title, body, children }: { title: string; body: string; children?: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-[100dvh] max-w-[1280px] flex-col px-4 md:px-10 py-10 lg:px-16">
      <Link href="/" aria-label="Rolling Now home" className="grid size-12 place-items-center rounded-full bg-black/40 text-white ring-1 ring-white/10">
        <Reel className="size-6" />
      </Link>
      <main className="flex flex-1 flex-col justify-center pb-24">
        <h1 className="max-w-[16ch] text-balance text-7xl font-extralight leading-[1.02] tracking-tight lg:text-8xl">{title}</h1>
        <p className="mt-7 max-w-[46ch] text-xl font-light leading-relaxed text-white/65">{body}</p>
        <div className="mt-12 flex flex-wrap gap-3">{children}</div>
      </main>
    </div>
  );
}

export const StatusLink = ({ href, children, quiet }: { href: string; children: ReactNode; quiet?: boolean }) => (
  <Link href={href} className={quiet ? ghost : primary}>
    {children}
  </Link>
);

export const statusButton = { primary, ghost };
