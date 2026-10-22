"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import type { Film, FilmDetail } from "@/lib/types";
import { loadFilm } from "@/app/actions";
import { FilmView } from "./film-view";

type Opener = { open: (film: Film, origin?: string) => void; go: (href: string) => void; isOpen: boolean };

export const FilmOpenerContext = createContext<Opener>({ open: () => {}, go: () => {}, isOpen: false });
export const useFilmOpener = () => useContext(FilmOpenerContext);

type Opened = { film: Film; origin?: string };

function FilmOverlay({ film, origin, onClose }: { film: Film; origin?: string; onClose: () => void }) {
  const [loaded, setLoaded] = useState<{ id: string; detail: FilmDetail | null } | null>(null);
  const detail = loaded?.id === film.id ? loaded.detail : null;
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    scroller.current?.scrollTo({ top: 0 });
    loadFilm(film.id)
      .then((d) => live && setLoaded({ id: film.id, detail: d }))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [film.id]);

  const close = useCallback(() => {
    scroller.current?.scrollTo({ top: 0 }); // so the image can fly back to its thumbnail
    onClose();
  }, [onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  return (
    <motion.div
      className="fixed inset-0 z-[60]"
      role="dialog"
      aria-modal="true"
      aria-label={film.title}
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 1, transition: { duration: 0.8 } }}
    >
      <motion.div
        className="absolute inset-0 bg-ground"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0, transition: { duration: 0.6 } }}
        transition={{ duration: 0.5 }}
      />
      <div ref={scroller} className="absolute inset-0 z-10 overflow-y-auto overflow-x-hidden">
        <FilmView
          film={film}
          detail={detail}
          layoutId={origin === "thumb" ? `thumb-${film.id}` : undefined}
          onBack={close}
          isSample={!film.poster?.startsWith("http")}
        />
      </div>
    </motion.div>
  );
}

export function FilmProvider({ children }: { children: ReactNode }) {
  const [opened, setOpened] = useState<Opened | null>(null);
  const pushed = useRef(false);
  const router = useRouter();

  const open = useCallback((film: Film, origin?: string) => {
    if (!pushed.current) {
      window.history.pushState({ film: film.id }, "", `/film/${film.id}`);
      pushed.current = true;
      setOpened({ film, origin });
    } else {
      window.history.replaceState({ film: film.id }, "", `/film/${film.id}`);
      setOpened({ film });
    }
  }, []);

  const close = useCallback(() => {
    if (pushed.current) window.history.back();
    else setOpened(null);
  }, []);

  // Leave the overlay and go to another page (e.g. a person's filmography).
  const go = useCallback(
    (href: string) => {
      pushed.current = false;
      setOpened(null);
      router.push(href);
    },
    [router],
  );

  useEffect(() => {
    const onPop = () => {
      if (!window.location.pathname.startsWith("/film/")) {
        pushed.current = false;
        setOpened(null);
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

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

  const value = useMemo(() => ({ open, go, isOpen: !!opened }), [open, go, opened]);

  return (
    <FilmOpenerContext.Provider value={value}>
      <LayoutGroup>
        {children}
        <AnimatePresence>
          {opened && <FilmOverlay key="film-overlay" film={opened.film} origin={opened.origin} onClose={close} />}
        </AnimatePresence>
      </LayoutGroup>
    </FilmOpenerContext.Provider>
  );
}
