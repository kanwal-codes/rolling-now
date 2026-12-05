import type { Film } from "./types";
import type { Criteria } from "./ask-types";
import type { Entry } from "./library";
import type { Settings } from "./settings";
import type { Preferences } from "./preferences";

/** A film the guide chose to show, with its own reason for this person. Mirrors Card in api/src/chat/agent.ts in the api. */
export type AgentCard = { film: Film; why: string; reasons: string[]; moods: string[]; streamingOn: string[]; onYourServices: boolean; onWatchlist: boolean };

export type Handlers = {
  onText: (delta: string) => void;
  onCards: (cards: AgentCard[]) => void;
  onCriteria: (c: Criteria) => void;
  onSuggestions: (chips: string[]) => void;
  onRetract: () => void; // the text so far was only narration before a lookup
  /** The guide took in what the person said about films it showed; for an account it is already saved, and this applies it on screen. */
  onFeedback?: (f: { text: string; liked: Film[]; disliked: Film[]; seen: Film[]; prefs: Preferences | null }) => void;
  onError: (message: string) => void;
};

/** Who is asking, as the api wants it: country, services and everything they have reacted to. Sample films (no numeric id) are left out. */
export function askPerson(library: Record<string, Entry>, settings: Settings) {
  return {
    region: settings.region,
    languages: settings.languages ?? [],
    preferences: settings.prefs ?? null,
    services: settings.services,
    library: Object.values(library)
      .filter((e) => /^\d+$/.test(e.film.id))
      .sort((a, b) => b.at - a.at) // the api learns taste from the newest and leaves out everything seen
      .slice(0, 5000)
      .map((e) => ({ id: Number(e.film.id), saved: !!e.saved, watched: !!e.watched, verdict: e.verdict ?? null, rating: e.rating ?? null, at: e.at })),
  };
}

/**
 * Asks the guide and hands back its answer as it is written. Resolves "ok" when the stream finished, "unavailable" when the guide cannot run (so the caller
 * can use the one-shot search instead), or the api's own message when it refused (daily limit, bad message).
 */
export async function streamAsk(body: unknown, h: Handlers, signal?: AbortSignal): Promise<"ok" | "unavailable" | { message: string }> {
  let res: Response;
  try {
    res = await fetch("/api/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
  } catch {
    return signal?.aborted ? "ok" : "unavailable";
  }
  if (res.status === 503) return "unavailable";
  if (!res.ok || !res.body) {
    let message = "";
    try {
      message = ((await res.json()) as { message?: string }).message ?? "";
    } catch {}
    return { message: res.status === 429 ? message || "Chat is busy right now. Try again later." : "That message could not be used. Try rephrasing it." };
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const dispatch = (block: string) => {
    let event = "message";
    let data = "";
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data += line.slice(5).trim();
    }
    if (!data) return;
    const d = JSON.parse(data);
    if (event === "text") h.onText(d.delta);
    else if (event === "cards") h.onCards(d);
    else if (event === "criteria") h.onCriteria(d);
    else if (event === "suggestions") h.onSuggestions(d);
    else if (event === "retract") h.onRetract();
    else if (event === "feedback") h.onFeedback?.(d);
    else if (event === "error") h.onError(d.message);
  };
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let cut: number;
      while ((cut = buffer.indexOf("\n\n")) >= 0) {
        dispatch(buffer.slice(0, cut));
        buffer = buffer.slice(cut + 2);
      }
    }
  } catch {
    if (!signal?.aborted) h.onError("The connection dropped. Try again.");
  }
  return "ok";
}
