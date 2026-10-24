import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const site = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000";
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/library", "/profile", "/settings", "/preferences", "/for-you", "/welcome", "/sign-in", "/sign-up", "/forgot-password", "/reset-password"] },
    sitemap: `${site}/sitemap.xml`,
  };
}
