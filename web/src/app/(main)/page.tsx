import { getHome } from "@/lib/films";
import { Hero } from "@/components/hero";
import { Catalogue, Trending } from "@/components/catalogue";
import { FirstRun } from "@/components/first-run";
import { Explore, ForYou } from "@/components/for-you";
import { Timely } from "@/components/timely";

export default async function Home() {
  const home = await getHome();
  return (
    <main>
      <FirstRun />
      <Hero picks={home.picks} />
      <ForYou />
      <Timely />
      <Trending films={home.trending} />
      <Catalogue home={home} />
      <Explore />
    </main>
  );
}
