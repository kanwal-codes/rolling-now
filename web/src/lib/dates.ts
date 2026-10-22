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
