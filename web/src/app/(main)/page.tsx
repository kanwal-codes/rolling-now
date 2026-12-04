import { getEditorial, getHome } from "@/lib/films";
import { AwardWinners } from "@/components/awards";
import { Hero } from "@/components/hero";
import { Because, Break, JoinBand, Moods } from "@/components/discover";
import { FirstRun } from "@/components/first-run";
import { Explore, ForYou } from "@/components/for-you";
import { LiveNow } from "@/components/watching";
import { PosterRow, Section, TopTen } from "@/components/home-cards";
import { MyServices, Timely } from "@/components/timely";

export default async function Home() {
  const [home, editorial] = await Promise.all([getHome(), getEditorial()]);
  const row = (id: string) => editorial.find((s) => s.id === id)?.films ?? [];
  const rated = row("top-rated");
  const hindi = row("popular-hi");
  const banner = rated.find((f) => f.backdrop);
  const surprise = rated.length ? rated : home.picks;
  return (
    <main>
      <FirstRun />
      <Hero picks={home.picks} surprise={surprise} />
      <LiveNow />
      <ForYou />
      <MyServices />
      {home.top?.length ? (
        <TopTen films={home.top} />
      ) : (
        <Section title="Trending this week">
          <PosterRow films={home.trending} />
        </Section>
      )}
      <Because />
      <Timely trending={home.trending.map((f) => f.id)} surprise={surprise} />
      <Moods home={home} />
      {home.awards && <AwardWinners awards={home.awards} />}
      {banner && <Break film={banner} />}
      {hindi.length > 0 && (
        <Section title="Popular in Hindi">
          <PosterRow films={hindi} />
        </Section>
      )}
      <Explore />
      <JoinBand />
    </main>
  );
}
