import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getFilmDetail } from "@/lib/detail";
import { FilmRoute } from "@/components/film-route";

async function FilmPageBody({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const detail = await getFilmDetail(id);
  if (!detail) notFound();
  return <FilmRoute detail={detail} />;
}

export default function Page({ params }: PageProps<"/film/[id]">) {
  return (
    <Suspense fallback={<div className="min-h-[100dvh] bg-ground" />}>
      <FilmPageBody params={params} />
    </Suspense>
  );
}
