import { Suspense } from "react";
import { FilmProvider } from "@/components/film-provider";
import { PillNav } from "@/components/pill-nav";
import { BackToTop } from "@/components/back-to-top";
import { Toaster } from "@/components/toaster";
import { Footer } from "@/components/footer";

export default function MainLayout({ children }: LayoutProps<"/">) {
  return (
    <FilmProvider>
      <Suspense fallback={null}>
        <PillNav />
      </Suspense>
      {children}
      <Suspense fallback={null}>
        <Footer />
      </Suspense>
      <BackToTop />
      <Toaster />
    </FilmProvider>
  );
}
