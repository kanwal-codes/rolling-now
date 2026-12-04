"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Image from "next/image";
import { ChartBar, GearSix, SignOut, SlidersHorizontal, Television, User, UserCircle, UsersThree } from "@phosphor-icons/react";
import { useAccount } from "@/lib/account";
import { REGIONS } from "@/lib/types";
import { useSettings } from "@/lib/settings";
import { refreshRequestCount, useRequestCount } from "@/lib/requests";

const items = [
  { href: "/profile", label: "Profile", Icon: UserCircle },
  { href: "/friends", label: "Friends", Icon: UsersThree },
  { href: "/preferences", label: "Preferences", Icon: SlidersHorizontal },
  { href: "/taste", label: "Taste profile", Icon: ChartBar },
  { href: "/services", label: "My services", Icon: Television },
  { href: "/settings", label: "Settings", Icon: GearSix },
];

export function Avatar({ name, src, size = 48 }: { name?: string; src?: string; size?: number }) {
  const initial = name?.trim()[0]?.toUpperCase();
  return (
    <span className="relative grid place-items-center overflow-hidden rounded-full bg-white/15 text-white" style={{ width: size, height: size, fontSize: size * 0.42 }}>
      {src ? <Image src={src} alt="" fill sizes={`${size}px`} unoptimized className="object-cover" /> : (initial ?? <User size={size * 0.5} />)}
    </span>
  );
}

export function ProfileMenu() {
  const path = usePathname();
  const reduce = useReducedMotion();
  const account = useAccount();
  const local = useSettings();
  const { region, services } = local;
  const name = account.signedIn ? (account.name ?? local.name) : local.name;
  const [openAt, setOpenAt] = useState<string | null>(null); // the page it was opened on, so navigating closes it
  const open = openAt === path;
  const setOpen = (v: boolean) => setOpenAt(v ? path : null);
  const requests = useRequestCount();
  const waiting = account.signedIn ? requests : 0;
  useEffect(() => {
    if (account.signedIn) void refreshRequestCount();
  }, [account.signedIn, path]);
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", down);
    window.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      window.removeEventListener("keydown", key);
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps -- setOpen only wraps a state setter

  const hydrated = useSyncExternalStore(() => () => {}, () => true, () => false);
  const guest = account.enabled && account.loaded && !account.signedIn; // sign-in exists here and nobody is signed in
  const here = ["/profile", "/settings", "/services", "/preferences", "/friends"].some((p) => path.startsWith(p));
  const country = REGIONS.find((r) => r.code === region)?.name ?? region;

  // Until the page is live and we know who is signed in, keep the corner empty rather than flash the wrong thing (and match the server's HTML).
  if (!hydrated || !account.loaded) return <div className="size-12 justify-self-end" />;

  return (
    <div ref={wrap} className="pointer-events-auto relative justify-self-end">
      <div className="flex items-center gap-2">
        {guest && (
          <>
            <Link href="/sign-in" className="rounded-full bg-black/40 px-5 py-3 text-[15px] text-white ring-1 ring-white/10 backdrop-blur-xl transition-colors hover:bg-black/60">
              Sign in
            </Link>
            <Link
              href="/sign-up"
              // Outlined at the top of a page, where the page has its own main action; filled once the person has scrolled past it, and outlined again beside the join band.
              className="rounded-full bg-black/40 px-5 py-3 text-[15px] text-white ring-1 ring-white/10 backdrop-blur-xl group-data-[scrolled=true]/head:bg-white group-data-[scrolled=true]/head:font-medium group-data-[scrolled=true]/head:text-black in-data-[join-in-view=true]:!bg-black/40 in-data-[join-in-view=true]:!text-white"
            >
              Sign up
            </Link>
          </>
        )}
        {!guest && (
          <button
            ref={trigger}
            type="button"
            aria-label={waiting ? `Account menu, ${waiting} follow ${waiting === 1 ? "request" : "requests"} waiting` : "Account menu"}
            aria-expanded={open}
            aria-haspopup="true"
            onClick={() => setOpen(!open)}
            className={`relative grid size-12 place-items-center rounded-full bg-black/40 ring-1 backdrop-blur-xl transition-colors hover:bg-black/60 ${open || here ? "ring-white/60" : "ring-white/10"}`}
          >
            <Avatar name={name} src={account.imageUrl} size={36} />
            {waiting > 0 && <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-white px-1 text-[11px] font-medium tabular-nums text-black">{waiting}</span>}
          </button>
        )}
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={reduce ? false : { opacity: 0, y: -8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            style={{ transformOrigin: "top right" }}
            className="absolute right-0 top-full mt-3 w-[300px] rounded-3xl bg-black/75 p-2 ring-1 ring-white/15 backdrop-blur-2xl"
          >
            <Link href="/profile" className="mb-1 flex items-center gap-4 rounded-2xl p-3 transition-colors hover:bg-white/10">
              <Avatar name={name} src={account.imageUrl} size={48} />
              <span className="min-w-0">
                <span className="block truncate text-base text-white">{name?.trim() || "Your profile"}</span>
                <span className="block truncate text-sm font-light text-white/55">
                  {account.signedIn && account.email ? account.email : country}
                  {!account.signedIn && services.length ? ` · ${services.length} ${services.length === 1 ? "service" : "services"}` : ""}
                </span>
              </span>
            </Link>
            <div className="mx-3 my-1 h-px bg-white/10" />
            <ul>
              {items.slice(1).map(({ href, label, Icon }) => (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={path.startsWith(href) ? "page" : undefined}
                    className="flex items-center gap-4 rounded-2xl px-3 py-3 text-[15px] text-white/85 transition-colors hover:bg-white/10 hover:text-white aria-[current=page]:bg-white/10"
                  >
                    <Icon size={20} className="text-white/60" />
                    {label}
                    {href === "/friends" && waiting > 0 && <span className="ml-auto grid h-6 min-w-6 place-items-center rounded-full bg-white px-1.5 text-[13px] font-medium tabular-nums text-black">{waiting}</span>}
                  </Link>
                </li>
              ))}
            </ul>
            {account.signedIn && (
              <>
                <div className="mx-3 my-1 h-px bg-white/10" />
                <button type="button" onClick={account.signOut} className="flex w-full items-center gap-4 rounded-2xl px-3 py-3 text-left text-[15px] text-white/85 transition-colors hover:bg-white/10 hover:text-white">
                  <SignOut size={20} className="text-white/60" />
                  Sign out
                </button>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
