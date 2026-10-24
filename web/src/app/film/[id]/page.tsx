import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFilmDetail } from "@/lib/detail";
import { FilmRoute } from "@/components/film-route";

async function FilmPageBody({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const detail = await getFilmDetail(id);
  if (!detail) notFound();
  return <FilmRoute detail={detail} />;
}

const short = (text: string, n = 180) => (text.length <= n ? text : `${text.slice(0, text.lastIndexOf(" ", n))}…`);

export async function generateMetadata({ params }: PageProps<"/film/[id]">): Promise<Metadata> {
  const detail = await getFilmDetail((await params).id);
  if (!detail) return { title: "Not found · Rolling Now" };
  const title = `${detail.title}${detail.year ? ` (${detail.year})` : ""} · Rolling Now`;
  const description = short(detail.tagline ? `${detail.tagline} ${detail.overview}` : detail.overview);
  const image = detail.backdrop ?? detail.poster;
  return { title, description, openGraph: { title, description, type: "video.movie", images: image ? [image] : undefined }, twitter: { title, description, images: image ? [image] : undefined } };
}

export default function Page({ params }: PageProps<"/film/[id]">) {
  return (
    <Suspense fallback={<div className="min-h-[100dvh] bg-ground" />}>
      <FilmPageBody params={params} />
    </Suspense>
  );
}
