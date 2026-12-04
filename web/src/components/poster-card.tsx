"use client";

import Image from "next/image";
import { motion, useReducedMotion } from "motion/react";
import type { Film } from "@/lib/types";
import { flyFrom, preloadFilm } from "@/lib/fly";
import { useFilmOpener } from "./film-provider";

export function PosterCard({ film, width = 176, note, className = "" }: { film: Film; width?: number | "100%"; note?: string; className?: string }) {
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
      className={`group min-w-0 shrink-0 text-left ${className}`}
      style={{ width }}
      aria-label={`${film.title}${film.year ? `, ${film.year}` : ""}`}
    >
      <div data-fly className="relative aspect-[2/3] overflow-hidden rounded-[14px] skeleton ring-1 ring-white/10 transition-shadow duration-300 group-hover:ring-2 group-hover:ring-white">
        {film.poster ? (
          <Image
            src={film.poster}
            alt=""
            fill
            sizes={typeof width === "number" ? `${width}px` : "(min-width: 768px) 17vw, 50vw"}
            ref={(img) => {
              if (img?.complete) img.dataset.loaded = "1"; // already there before the page woke up, so onLoad will not fire
            }}
            onLoad={(e) => (e.currentTarget.dataset.loaded = "1")}
            className="object-cover object-top opacity-0 transition-[opacity,scale] duration-500 group-hover:scale-[1.04] data-[loaded]:opacity-100"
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
