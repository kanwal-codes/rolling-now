"use client";

import { toast } from "./toast";

/** Shares a link through the device's share sheet where there is one, and copies it otherwise. */
export async function share(url: string, title: string, thumb?: string | null) {
  if (typeof navigator.share === "function" && matchMedia("(pointer: coarse)").matches) {
    try {
      await navigator.share({ url, title });
      return;
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast({ key: `share:${url}`, text: "Link copied", sub: title, thumb });
  } catch {
    window.prompt("Copy this link", url);
  }
}
