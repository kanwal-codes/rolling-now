import { getHome } from "@/lib/films";
import { Hero } from "@/components/hero";
import { Catalogue } from "@/components/catalogue";
import { FirstRun } from "@/components/first-run";

export default async function Home() {
  const home = await getHome();
  return (
    <main>
      <FirstRun />
      <Hero picks={home.picks} />
      <Catalogue home={home} />
    </main>
  );
}
