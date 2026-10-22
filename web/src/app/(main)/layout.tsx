import { Suspense } from "react";
import { FilmProvider } from "@/components/film-provider";
import { PillNav } from "@/components/pill-nav";

export default function MainLayout({ children }: LayoutProps<"/">) {
  return (
    <FilmProvider>
      <Suspense fallback={null}>
        <PillNav />
      </Suspense>
      {children}
    </FilmProvider>
  );
}
