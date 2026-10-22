import type { Metadata } from "next";
import { Outfit } from "next/font/google";
import "./globals.css";
import { ClerkProvider } from "@clerk/nextjs";
import { Providers } from "@/components/providers";
import { ClerkAccount } from "@/lib/account";
import { SyncProvider } from "@/components/sync-provider";
import { clerkConfigured } from "@/lib/clerk-config";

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
          {clerkConfigured ? (
            <ClerkProvider
              signInUrl="/sign-in"
              signUpUrl="/sign-up"
              appearance={{ variables: { colorBackground: "#16161b", colorForeground: "#f3f2ef", colorMutedForeground: "#a3a29e", colorPrimary: "#ffffff", colorPrimaryForeground: "#000000", colorInput: "#0c0c0f", colorInputForeground: "#f3f2ef", borderRadius: "14px", fontFamily: "var(--font-outfit), system-ui, sans-serif" } }}
            >
              <ClerkAccount>
                <SyncProvider>{children}</SyncProvider>
              </ClerkAccount>
            </ClerkProvider>
          ) : (
            children
          )}
        </Providers>
      </body>
    </html>
  );
}
