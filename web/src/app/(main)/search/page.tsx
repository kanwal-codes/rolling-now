import { Suspense } from "react";
import { searchFilms, type SearchParams } from "@/lib/search";
import { SearchView } from "@/components/search-view";

async function Body({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const params: SearchParams = {
    q: one("q"),
    mood: one("mood") as SearchParams["mood"],
    runtime: one("runtime") as SearchParams["runtime"],
    decade: one("decade"),
    sort: one("sort") as SearchParams["sort"],
    region: one("region"),
    providers: one("providers"),
  };
  const films = await searchFilms(params);
  return <SearchView params={params} films={films} />;
}

export default function Page({ searchParams }: PageProps<"/search">) {
  return (
    <Suspense fallback={<main className="min-h-[100dvh]" />}>
      <Body searchParams={searchParams} />
    </Suspense>
  );
}
