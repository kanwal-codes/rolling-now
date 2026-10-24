import type { MetadataRoute } from "next";
import { getHome } from "@/lib/films";

/** The public pages, and the films on the home page (the popular ones, which are the ones worth finding by search). */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000";
  const home = await getHome();
  const ids = new Set([...home.picks, ...home.trending, ...Object.values(home.moods).flat()].map((f) => f.id));
  return [
    ...["", "/new", "/ask", "/search"].map((path) => ({ url: `${site}${path}` })),
    ...[...ids].map((id) => ({ url: `${site}/film/${id}` })),
  ];
}
