import type { Metadata, Viewport } from "next";
import { Outfit } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/providers";
import { AccountProvider } from "@/lib/account";
import { SyncProvider } from "@/components/sync-provider";
import { Toaster } from "@/components/toaster";

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
  weight: ["200", "300", "400", "500", "600"],
});

const site = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: "Rolling Now",
  description: "Find what to watch tonight.",
  openGraph: { siteName: "Rolling Now", type: "website" },
  twitter: { card: "summary_large_image" },
};

// "cover" is what makes env(safe-area-inset-*) report the home-indicator space on phones.
export const viewport: Viewport = { viewportFit: "cover" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${outfit.variable} antialiased`}>
      <body>
        <Providers>
          <AccountProvider>
            <SyncProvider>{children}</SyncProvider>
            <Toaster />
          </AccountProvider>
        </Providers>
      </body>
    </html>
  );
}
