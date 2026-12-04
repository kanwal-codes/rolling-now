const day = 864e5;
const at = (iso: string) => new Date(`${iso}T12:00:00`);

export const daysUntil = (iso: string) => Math.round((at(iso).getTime() - Date.now()) / day);
export const shortDate = (iso: string) => at(iso).toLocaleDateString("en-CA", { month: "short", day: "numeric" });
export const monthOf = (iso: string) => at(iso).toLocaleDateString("en-CA", { month: "long", year: "numeric" });

export function whenLabel(iso: string) {
  const n = daysUntil(iso);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n > 1) return `In ${n} days`;
  if (n === -1) return "Yesterday";
  return `${-n} days ago`;
}

// The helpers below take a moment (ms), as the diary and the friends feed send it.
const midnight = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);
const daysAgo = (ms: number) => Math.round((midnight(Date.now()) - midnight(ms)) / day);
const dayMonth = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { month: "short", day: "numeric" });

export const dayGroup = (ms: number) => (daysAgo(ms) < 1 ? "Today" : daysAgo(ms) < 7 ? "This week" : "Earlier");

/** "2 hours ago" today, the weekday within a week, then the date. Starts in lower case where it can follow a comma. */
export function ago(ms: number) {
  const days = daysAgo(ms);
  if (days >= 7) return dayMonth(ms);
  if (days >= 1) return days === 1 ? "yesterday" : weekday(ms);
  const minutes = Math.max(0, Math.round((Date.now() - ms) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;
  const hours = Math.round(minutes / 60);
  return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
}

const weekday = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { weekday: "long" });

/** The day something happened, to follow "for" or similar: "today", "yesterday", "Friday", "Nov 3". */
export function dayName(ms: number) {
  const days = daysAgo(ms);
  return days < 1 ? "today" : days === 1 ? "yesterday" : days < 7 ? weekday(ms) : dayMonth(ms);
}

/** "yesterday at 9:12 pm", "on Friday at 8:00 pm" */
export function dayAndTime(ms: number) {
  const day = dayName(ms);
  return `${daysAgo(ms) > 1 ? "on " : ""}${day} at ${new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).toLowerCase().replace(/\s/g, "\u00a0")}`;
}

/** "December", with the year once it is not this one. */
export function monthName(ms: number) {
  const d = new Date(ms);
  return d.toLocaleDateString("en-CA", { month: "long", ...(d.getFullYear() !== new Date().getFullYear() && { year: "numeric" }) });
}

export function watchedWhen(ms: number) {
  const days = daysAgo(ms);
  return days < 1 ? "Watched today" : days === 1 ? "Watched yesterday" : days < 7 ? `Watched on ${weekday(ms)}` : `Watched in ${monthName(ms)}`;
}
