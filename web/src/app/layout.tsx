import type { Metadata } from "next";
import { Outfit } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/providers";
import { AccountProvider } from "@/lib/account";
import { SyncProvider } from "@/components/sync-provider";

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
  weight: ["200", "300", "400", "500", "600"],
});

export const metadata: Metadata = {
  title: "Rolling Now",
  description: "Find what to watch tonight.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${outfit.variable} antialiased`}>
      <body>
        <Providers>
          <AccountProvider>
            <SyncProvider>{children}</SyncProvider>
          </AccountProvider>
        </Providers>
      </body>
    </html>
  );
}
