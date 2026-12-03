"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "motion/react";
import type { Film, FilmDetail } from "@/lib/types";
import { measure, onScreen, type Fly } from "@/lib/fly";
import { fetchDetail, lastOpened } from "@/lib/film-cache";
import { FilmView } from "./film-view";
import { Flyer } from "./film-flyer";

// "thumb" is the Top picks strip, whose pictures hand over through a shared layout. A Fly is any other card's picture, which the Flyer grows.
type Origin = "thumb" | Fly;
type Opener = { open: (film: Film, origin?: Origin) => void; go: (href: string) => void; isOpen: boolean };

export const FilmOpenerContext = createContext<Opener>({ open: () => {}, go: () => {}, isOpen: false });
export const useFilmOpener = () => useContext(FilmOpenerContext);

type Opened = { film: Film; origin?: "thumb"; lead: number };
type Flying = { film: Film; fly: Fly; dir: "open" | "close" };

// While the picture is still growing, the film page waits to reveal its title so the title arrives as the picture lands.
const LEAD = 0.28;

function FilmOverlay({
  film,
  origin,
  lead,
  closing,
  onHeroReady,
  onClose,
}: {
  film: Film;
  origin?: "thumb";
  lead: number;
  closing: boolean;
  onHeroReady: () => void;
  onClose: () => void;
}) {
  const [loaded, setLoaded] = useState<{ id: string; detail: FilmDetail | null } | null>(null);
  const detail = loaded?.id === film.id ? loaded.detail : null;
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    scroller.current?.scrollTo({ top: 0 });
    fetchDetail(film.id)
      .then((d) => live && setLoaded({ id: film.id, detail: d }))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [film.id]);

  const close = useCallback(() => {
    if (!closing) scroller.current?.scrollTo({ top: 0 }); // so a shared-layout picture can fly back to its thumbnail
    onClose();
  }, [onClose, closing]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  return (
    <motion.div
      className="fixed inset-0 z-[60]"
      style={{ pointerEvents: closing ? "none" : undefined }}
      role="dialog"
      aria-modal="true"
      aria-label={film.title}
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 1, transition: { duration: 0.65 } }}
    >
      <motion.div
        className="absolute inset-0 bg-ground"
        initial={{ opacity: 0 }}
        animate={{ opacity: closing ? 0 : 1 }}
        exit={{ opacity: 0, transition: { duration: 0.5 } }}
        transition={{ duration: closing ? 0.7 : 0.35 }}
      />
      {/* When the picture is flying home, the page's own content steps aside at once so only the picture is left. */}
      <motion.div ref={scroller} className="absolute inset-0 z-10 overflow-y-auto overflow-x-hidden" animate={{ opacity: closing ? 0 : 1 }} transition={{ duration: closing ? 0.15 : 0 }}>
        <FilmView
          key={film.id}
          film={film}
          detail={detail}
          layoutId={origin === "thumb" ? `thumb-${film.id}` : undefined}
          lead={lead}
          onHeroReady={onHeroReady}
          onBack={close}
          isSample={!film.poster?.startsWith("http")}
        />
      </motion.div>
    </motion.div>
  );
}

export function FilmProvider({ children }: { children: ReactNode }) {
  const [opened, setOpened] = useState<Opened | null>(null);
  const [flying, setFlying] = useState<Flying | null>(null);
  const [closing, setClosing] = useState(false);
  const reduce = useReducedMotion();
  const router = useRouter();

  const pushed = useRef(false);
  const stack = useRef<Film[]>([]); // the films opened one from another, oldest first, so Back steps back through them
  const openedRef = useRef<Opened | null>(null);
  const origin = useRef<Fly | null>(null); // the card the film grew from, hidden while its picture is away
  const scrollY = useRef(0); // where the page was when the film opened, put back when it closes
  const heroReady = useRef<{ promise: Promise<void>; resolve: () => void } | null>(null);
  useEffect(() => {
    openedRef.current = opened;
  }, [opened]);

  const hold = useCallback(() => heroReady.current?.promise ?? Promise.resolve(), []);
  const onHeroReady = useCallback(() => heroReady.current?.resolve(), []);

  const showCard = useCallback(() => {
    if (origin.current) origin.current.el.style.visibility = "";
    origin.current = null;
  }, []);

  const finish = useCallback(() => {
    stack.current = [];
    showCard();
    setFlying(null);
    setOpened(null);
    // The page behind keeps its place; this only guards against the router resetting it on the way back.
    requestAnimationFrame(() => {
      if (Math.abs(window.scrollY - scrollY.current) > 1) window.scrollTo(0, scrollY.current);
    });
  }, [showCard]);

  const beginClose = useCallback(() => {
    const cur = openedRef.current;
    if (!cur) return;
    const o = origin.current;
    const live = o && o.el.isConnected ? measure(o.el) : null;
    if (o && live && !reduce && onScreen(live)) {
      setClosing(true);
      setFlying({ film: cur.film, fly: { ...o, rect: live }, dir: "close" });
    } else {
      // A picture that hands back through the shared layout flies home on its own; the rest of the page steps aside at once instead of hanging on to the end.
      if (!reduce && cur.origin === "thumb") document.documentElement.dataset.filmLeaving = "true";
      finish();
    }
  }, [reduce, finish]);

  const open = useCallback(
    (film: Film, o?: Origin) => {
      lastOpened.set({ id: film.id, title: film.title });
      if (!pushed.current) {
        stack.current = [film];
        scrollY.current = window.scrollY;
        window.history.pushState({ film: film.id }, "", `/film/${film.id}`);
        pushed.current = true;
        setClosing(false);
        delete document.documentElement.dataset.filmLeaving;
        let resolve: () => void = () => {};
        heroReady.current = { promise: new Promise<void>((r) => (resolve = r)), resolve: () => resolve() };
        if (o && o !== "thumb" && !reduce) {
          origin.current = o;
          o.el.style.visibility = "hidden";
          setFlying({ film, fly: o, dir: "open" });
          setOpened({ film, lead: LEAD });
        } else {
          setOpened({ film, origin: o === "thumb" ? "thumb" : undefined, lead: 0 });
        }
      } else {
        // Another film from inside the page: it opens the same way, and Back returns to the film we were on. The page behind keeps the card the first film grew from.
        window.history.pushState({ film: film.id }, "", `/film/${film.id}`);
        stack.current.push(film);
        setClosing(false);
        let resolve: () => void = () => {};
        heroReady.current = { promise: new Promise<void>((r) => (resolve = r)), resolve: () => resolve() };
        if (o && o !== "thumb" && !reduce) {
          o.el.style.visibility = "hidden"; // it is part of the page that is about to be replaced
          setFlying({ film, fly: o, dir: "open" });
          setOpened({ film, lead: LEAD });
        } else {
          setFlying(null);
          setOpened({ film, lead: 0 });
        }
      }
    },
    [reduce],
  );

  const close = useCallback(() => {
    if (pushed.current) window.history.back(); // the popstate below does the closing
    else beginClose();
  }, [beginClose]);

  // Leave the overlay and go to another page (e.g. a person's filmography).
  const go = useCallback(
    (href: string) => {
      pushed.current = false;
      stack.current = [];
      showCard();
      setFlying(null);
      setOpened(null);
      router.push(href);
    },
    [router, showCard],
  );

  useEffect(() => {
    const onPop = () => {
      const path = window.location.pathname;
      if (!path.startsWith("/film/")) {
        pushed.current = false;
        stack.current = [];
        beginClose();
        return;
      }
      if (!pushed.current) return; // a film page opened straight from a link is the route's own business
      // Back (or forward) between films opened one from another
      const id = path.slice("/film/".length);
      const st = stack.current;
      if (st.length > 1 && st[st.length - 2].id === id) {
        st.pop();
        setFlying(null);
        setOpened({ film: st[st.length - 1], lead: 0 });
      } else if (st[st.length - 1]?.id !== id) {
        void fetchDetail(id).then((d) => {
          if (!d) return;
          stack.current.push(d);
          setOpened({ film: d, lead: 0 });
        });
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [beginClose]);

  useEffect(() => {
    const root = document.documentElement;
    if (opened) {
      root.dataset.filmOpen = "true";
      document.body.style.overflow = "hidden";
    } else {
      delete root.dataset.filmOpen;
      document.body.style.overflow = "";
    }
  }, [opened]);

  const flyerDone = useCallback((dir: "open" | "close") => (dir === "open" ? setFlying(null) : finish()), [finish]);

  const value = useMemo(() => ({ open, go, isOpen: !!opened }), [open, go, opened]);

  return (
    <FilmOpenerContext.Provider value={value}>
      <LayoutGroup>
        {children}
        <AnimatePresence onExitComplete={() => delete document.documentElement.dataset.filmLeaving}>
          {opened && (
            <FilmOverlay key="film-overlay" film={opened.film} origin={opened.origin} lead={opened.lead} closing={closing} onHeroReady={onHeroReady} onClose={close} />
          )}
        </AnimatePresence>
        {flying && (
          <Flyer
            from={flying.fly.rect}
            poster={flying.fly.src}
            backdrop={flying.film.backdrop ?? flying.film.thumb}
            dir={flying.dir}
            hold={hold}
            onDone={flyerDone}
          />
        )}
      </LayoutGroup>
    </FilmOpenerContext.Provider>
  );
}
