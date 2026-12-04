import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSharedList } from "@/lib/shared-list";
import { PosterCard } from "@/components/poster-card";

export async function generateMetadata({ params }: PageProps<"/list/[token]">): Promise<Metadata> {
  const list = await getSharedList((await params).token);
  if (!list) return { title: "Not found · Rolling Now" };
  const title = `${list.name}${list.by ? `, a list by ${list.by}` : ""} · Rolling Now`;
  const description = `${list.films.length} ${list.films.length === 1 ? "film" : "films"}: ${list.films.slice(0, 4).map((f) => f.title).join(", ")}${list.films.length > 4 ? " and more" : ""}.`;
  const image = list.films.find((f) => f.backdrop)?.backdrop ?? list.films.find((f) => f.poster)?.poster;
  return { title, description, openGraph: { title, description, images: image ? [image] : undefined }, twitter: { title, description, images: image ? [image] : undefined } };
}

async function Body({ params }: { params: Promise<{ token: string }> }) {
  const list = await getSharedList((await params).token);
  if (!list) notFound();
  return (
    <main className="mx-auto min-h-[100dvh] max-w-[1600px] px-4 md:px-10 pb-32 pt-40 lg:px-16">
      <p className="text-sm font-normal text-white/55">{list.by ? `A list by ${list.by}` : "A shared list"}</p>
      <h1 className="mt-3 text-balance text-6xl font-extralight tracking-tight">{list.name}</h1>
      <p className="mt-4 text-base font-light text-white/55">
        {list.films.length} {list.films.length === 1 ? "film" : "films"}
      </p>
      {list.films.length === 0 ? (
        <p className="mt-14 max-w-[40ch] text-3xl font-extralight leading-tight text-white/70">Nothing in this list yet.</p>
      ) : (
        <div className="mt-12 grid grid-cols-[repeat(auto-fill,minmax(176px,1fr))] gap-x-5 gap-y-10">
          {list.films.map((f) => (
            <PosterCard key={f.id} film={f} width={176} />
          ))}
        </div>
      )}
      <div className="mt-24 flex flex-wrap items-center gap-4">
        <Link href="/sign-up" className="rounded-full bg-white px-7 py-3 text-[15px] font-medium text-black transition-transform active:scale-[0.98]">
          Make your own lists
        </Link>
        <Link href="/" className="rounded-full px-7 py-3 text-[15px] text-white/85 ring-1 ring-white/20 hover:bg-white/10">
          Browse films
        </Link>
      </div>
    </main>
  );
}

export default function Page({ params }: PageProps<"/list/[token]">) {
  return (
    <Suspense fallback={<main className="min-h-[100dvh]" />}>
      <Body params={params} />
    </Suspense>
  );
}
