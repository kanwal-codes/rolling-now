import { getHome } from "@/lib/films";
import { MOODS, type Film, type MoodKey } from "@/lib/types";
import { Onboarding } from "@/components/onboarding";

export const metadata = { title: "Welcome · Rolling Now" };

export default async function Page() {
  const home = await getHome();
  const films = home.trending.slice(0, 12).map((film: Film) => ({
    film,
    moods: MOODS.map((m) => m.key).filter((k: MoodKey) => home.moods[k].some((f) => f.id === film.id)),
  }));
  return <Onboarding films={films} />;
}
