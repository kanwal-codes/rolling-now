"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { MagnifyingGlass, X } from "@phosphor-icons/react";
import { BackButton } from "./back-button";
import { ProfileMenu } from "./profile-menu";

const items = [
  { label: "Discover", href: "/" },
  { label: "New", href: "/new" },
  { label: "Ask", href: "/ask" },
  { label: "Library", href: "/library" },
];

/** Pages you go into and come back out of (settings, a person) show only a back button; the main row with the logo, the tabs and the account stays on the main pages. */
const INNER = ["/services", "/settings", "/profile", "/preferences", "/taste", "/person", "/for-you", "/list", "/friends", "/u"];

const glass = "bg-black/40 backdrop-blur-xl ring-1 ring-white/10";
const round = "grid size-11 place-items-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-white";

export function Reel({ className }: { className?: string }) {
  const holes = Array.from({ length: 6 }, (_, i) => {
    const a = ((-90 + i * 60) * Math.PI) / 180;
    return { x: 12 + 6.3 * Math.cos(a), y: 12 + 6.3 * Math.sin(a) };
  });
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="10.25" fill="none" stroke="currentColor" strokeWidth="1.4" />
      {holes.map((h, i) => (
        <circle key={i} cx={h.x} cy={h.y} r="1.7" fill="currentColor" />
      ))}
      <circle cx="12" cy="12" r="1.3" fill="currentColor" />
    </svg>
  );
}

/** Whether the page has been scrolled off its top, and whether the last real movement was downwards. */
function useHeaderScroll(path: string) {
  const [state, setState] = useState({ scrolled: false, down: false });
  useEffect(() => {
    let last = window.scrollY;
    const on = () => {
      const y = window.scrollY;
      const moved = Math.abs(y - last) > 6;
      const down = y > last && y > 200;
      if (moved) last = y;
      setState((s) => {
        const next = { scrolled: y > 40, down: moved ? down : s.down && y > 40 };
        return next.scrolled === s.scrolled && next.down === s.down ? s : next;
      });
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, [path]);
  return state;
}

export function PillNav() {
  const path = usePathname();
  const searching = path.startsWith("/search");
  const router = useRouter();
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const { scrolled, down } = useHeaderScroll(path);
  const close = () => {
    setOpen(false);
    setQ("");
    requestAnimationFrame(() => trigger.current?.focus());
  };
  const inner = INNER.some((p) => path === p || path.startsWith(`${p}/`));
  const fade = { initial: reduce ? false : { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.25, delay: 0.12 } } as const;
  if (inner) return <BackButton />;
  return (
    <>
    {/* Clear over the top of a page; once scrolled it takes a dark backing, and on phones it steps aside while the page moves down. */}
    <header
      data-scrolled={scrolled}
      className={`group/head fixed inset-x-0 top-0 z-50 px-4 transition-[opacity,translate,visibility,padding,background-color] duration-200 ease-out md:px-6 lg:px-10 in-data-[film-open=true]:invisible in-data-[film-open=true]:opacity-0 motion-reduce:transition-none ${
        scrolled ? "bg-ground/85 py-2.5 backdrop-blur-xl md:py-3" : "pointer-events-none py-4 md:py-6"
      } ${down && !searching ? "max-md:-translate-y-full max-md:focus-within:translate-y-0" : "" /* Search keeps its header: the filter row sticks under it */}`}
    >
      <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3 lg:grid lg:grid-cols-[1fr_auto_1fr]">
        <Link
          href="/"
          aria-label="Rolling Now home"
          className={`pointer-events-auto grid size-12 place-items-center justify-self-start rounded-full text-white ${glass}`}
        >
          <Reel className="size-6" />
        </Link>

        <nav aria-label="Main" className="pointer-events-auto hidden items-center gap-3 md:flex">
          <motion.div
            layout
            style={{ borderRadius: 9999 }}
            transition={{ layout: { duration: reduce ? 0 : 0.5, ease: [0.32, 0.72, 0, 1] } }}
            className={`flex items-center gap-1 p-1 ${glass} ${open ? "w-[min(560px,56vw)]" : ""}`}
          >
            {/* initial={false}: the pill is simply there on arrival, and fades only when it swaps with the search field */}
            <AnimatePresence initial={false}>
            {open ? (
              <motion.form
                key="bar"
                {...fade}
                role="search"
                onSubmit={(e) => {
                  e.preventDefault();
                  router.push(q.trim() ? `/search?q=${encodeURIComponent(q.trim())}` : "/search");
                  close();
                }}
                onKeyDown={(e) => e.key === "Escape" && close()}
                className="flex min-w-0 flex-1 items-center"
              >
                <MagnifyingGlass size={20} className="ml-4 shrink-0 text-white/60" />
                <label htmlFor="nav-search" className="sr-only">
                  Search films, directors and cast
                </label>
                <input
                  id="nav-search"
                  autoFocus
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Films, directors, cast"
                  autoComplete="off"
                  className="min-w-0 flex-1 bg-transparent px-3 py-2.5 text-[15px] text-white outline-none placeholder:text-white/45"
                />
                <button type="button" aria-label="Close search" onClick={close} className="grid size-11 shrink-0 place-items-center rounded-full bg-white text-black">
                  <X size={18} weight="bold" />
                </button>
              </motion.form>
            ) : (
              <motion.div key="pill" {...fade} className="flex items-center gap-1">
                {items.map((item) => {
                  const active = item.href === "/" ? path === "/" : path.startsWith(item.href);
                  return (
                    <Link
                      key={item.label}
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={
                        active
                          ? "rounded-full bg-white px-3.5 py-2.5 text-[15px] font-medium text-black lg:px-5"
                          : "rounded-full px-3.5 py-2.5 text-[15px] font-normal text-white/75 transition-colors hover:bg-white/10 hover:text-white lg:px-5"
                      }
                    >
                      {item.label}
                    </Link>
                  );
                })}
                <button
                  ref={trigger}
                  type="button"
                  aria-label="Search"
                  aria-current={searching ? "page" : undefined}
                  onClick={() => setOpen(true)}
                  className={searching ? "grid size-11 place-items-center rounded-full bg-white text-black" : round}
                >
                  <MagnifyingGlass size={20} weight="regular" />
                </button>
              </motion.div>
            )}
            </AnimatePresence>
          </motion.div>
        </nav>

        <ProfileMenu />
      </div>
    </header>
    <TabBar path={path} />
    </>
  );
}

const tabs = [...items, { label: "Search", href: "/search" }];

/** Phones get the main row at the bottom, within reach of a thumb; the top keeps only the logo and the account. */
function TabBar({ path }: { path: string }) {
  return (
    <nav
      aria-label="Main"
      className={`fixed inset-x-2.5 bottom-[max(0.625rem,env(safe-area-inset-bottom))] z-50 flex rounded-full p-1.5 md:hidden in-data-[film-open=true]:invisible ${glass}`}
    >
      {tabs.map((t) => {
        const active = t.href === "/" ? path === "/" : path.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={`grid min-h-12 flex-1 place-items-center rounded-full text-[13px] ${active ? "bg-white font-medium text-black" : "text-white/80"}`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
