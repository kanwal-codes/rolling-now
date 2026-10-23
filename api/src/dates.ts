/** Dates as the server's calendar day, "YYYY-MM-DD". */
export const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** The day `offset` days from today (negative is the past). */
export const dayFromNow = (offset: number) => isoDate(new Date(Date.now() + offset * 86_400_000));
