import { getHome } from "@/lib/films";
import { Hero } from "@/components/hero";
import { Catalogue } from "@/components/catalogue";
import { FirstRun } from "@/components/first-run";
import { Explore, ForYou } from "@/components/for-you";

export default async function Home() {
  const home = await getHome();
  return (
    <main>
      <FirstRun />
      <Hero picks={home.picks} />
      <ForYou />
      <Catalogue home={home} />
      <Explore />
    </main>
  );
}
