"use client";

import Image from "next/image";
import { motion, useReducedMotion } from "motion/react";
import type { Film } from "@/lib/types";
import { flyFrom, preloadFilm } from "@/lib/fly";
import { useFilmOpener } from "./film-provider";

export function PosterCard({ film, width = 176, note }: { film: Film; width?: number; note?: string }) {
  const reduce = useReducedMotion();
  const { open } = useFilmOpener();
  return (
    <motion.button
      type="button"
      onClick={(e) => open(film, flyFrom(e.currentTarget))}
      onPointerEnter={() => preloadFilm(film)}
      onFocus={() => preloadFilm(film)}
      whileHover={reduce ? undefined : { y: -4 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
      className="group shrink-0 text-left"
      style={{ width }}
      aria-label={`${film.title}${film.year ? `, ${film.year}` : ""}`}
    >
      <div data-fly className="relative aspect-[2/3] overflow-hidden rounded-[14px] bg-surface ring-1 ring-white/10 transition-shadow duration-300 group-hover:ring-2 group-hover:ring-white">
        {film.poster ? (
          <Image
            src={film.poster}
            alt=""
            fill
            sizes={`${width}px`}
            className="object-cover object-top transition-transform duration-500 group-hover:scale-[1.04]"
          />
        ) : (
          <span className="absolute inset-0 grid place-items-center p-4 text-center text-sm text-white/60">{film.title}</span>
        )}
      </div>
      <p className="mt-3 truncate text-[15px] font-normal text-white/90">{film.title}</p>
      <p className="text-sm font-light tabular-nums text-white/50">
        {note ?? [film.year || null, film.runtime ? `${film.runtime} min` : null].filter(Boolean).join(" · ")}
      </p>
    </motion.button>
  );
}
