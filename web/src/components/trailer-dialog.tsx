"use client";

import { useEffect, useRef } from "react";
import { X } from "@phosphor-icons/react";

/** A film's trailer from YouTube, over the page. Escape or a click outside closes it, and nothing loads from YouTube until it is opened. */
export function TrailerDialog({ videoKey, title, onClose }: { videoKey: string; title: string; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    close.current?.focus();
    // Capture phase, so the film page behind does not also take this Escape and close itself.
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-label={`${title}, trailer`} onClick={onClose} className="fixed inset-0 z-[80] grid place-items-center bg-black/85 p-6 backdrop-blur-sm">
      <div onClick={(e) => e.stopPropagation()} className="relative aspect-video w-full max-w-[1100px] overflow-hidden rounded-[20px] bg-black ring-1 ring-white/10">
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoKey)}?autoplay=1&rel=0`}
          title={`${title}, trailer`}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className="absolute inset-0 size-full"
        />
      </div>
      <button ref={close} type="button" aria-label="Close trailer" onClick={onClose} className="absolute right-8 top-6 grid size-12 place-items-center rounded-full bg-white/10 text-white ring-1 ring-white/15 hover:bg-white/20">
        <X size={20} />
      </button>
    </div>
  );
}
