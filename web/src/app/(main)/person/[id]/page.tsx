import { Suspense } from "react";
import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { getPerson } from "@/lib/person";
import { PosterCard } from "@/components/poster-card";

async function Body({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await getPerson(id);
  if (!p) notFound();
  const born = [p.born && new Date(`${p.born}T12:00:00`).toLocaleDateString("en-CA", { year: "numeric", month: "long", day: "numeric" }), p.place].filter(Boolean).join(", ");
  // A long biography is cut after a whole sentence, so it never ends mid-thought.
  const stop = p.bio.lastIndexOf(". ", 900);
  const bio = p.bio.length <= 900 ? p.bio : stop > 300 ? p.bio.slice(0, stop + 1) : `${p.bio.slice(0, p.bio.lastIndexOf(" ", 900))}…`;

  return (
    <main className="mx-auto min-h-[100dvh] max-w-[1280px] px-4 md:px-10 pb-32 pt-32 lg:px-16">
      <div className="grid gap-14 md:grid-cols-[240px_minmax(0,1fr)] md:gap-20">
        <div className="relative aspect-[3/4] w-[240px] overflow-hidden rounded-[18px] bg-surface ring-1 ring-white/10">
          {p.photo ? (
            <Image src={p.photo} alt={p.name} fill sizes="240px" priority className="object-cover" />
          ) : (
            <span className="absolute inset-0 grid place-items-center text-7xl font-extralight text-white/30">{p.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}</span>
          )}
        </div>
        <div>
          <p className="text-sm font-normal text-white/55">{p.known}</p>
          <h1 className="mt-3 text-balance text-7xl font-extralight leading-[1.02] tracking-tight">{p.name}</h1>
          {born && <p className="mt-5 text-base font-light text-white/55">Born {born}</p>}
          {bio && <p className="mt-8 max-w-[62ch] text-lg font-light leading-[1.75] text-white/80">{bio}</p>}
        </div>
      </div>

      <section className="mt-24">
        <h2 className="text-3xl font-light tracking-tight">Films</h2>
        <div className="mt-8 grid grid-cols-[repeat(auto-fill,minmax(176px,1fr))] gap-x-5 gap-y-10">
          {p.films.map((f) => (
            <PosterCard key={f.id} film={f} width={176} note={[f.year || null, f.job].filter(Boolean).join(" · ")} />
          ))}
        </div>
      </section>

      <p className="mt-24 text-sm font-light text-white/40">
        {p.source === "sample" ? "Sample data from public-domain films." : "Data from TMDB. This product is not endorsed or certified by TMDB."}
      </p>
    </main>
  );
}

export async function generateMetadata({ params }: PageProps<"/person/[id]">): Promise<Metadata> {
  const p = await getPerson((await params).id);
  if (!p) return { title: "Not found · Rolling Now" };
  const title = `${p.name} · Rolling Now`;
  const description = p.bio ? `${p.bio.slice(0, p.bio.lastIndexOf(" ", 180) > 0 ? p.bio.lastIndexOf(" ", 180) : 180)}…` : `Films with ${p.name}.`;
  return { title, description, openGraph: { title, description, type: "profile", images: p.photo ? [p.photo] : undefined }, twitter: { title, description, images: p.photo ? [p.photo] : undefined } };
}

export default function Page({ params }: PageProps<"/person/[id]">) {
  return (
    <Suspense fallback={<main className="min-h-[100dvh]" />}>
      <Body params={params} />
    </Suspense>
  );
}
