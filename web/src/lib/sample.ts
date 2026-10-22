import { REGIONS, type Film, type NewFilms, type PersonDetail, type FilmDetail, type Home, type MoodKey, type Provider, type RegionAvailability } from "./types";

// Public-domain films from Wikimedia Commons. Used only when TMDB_READ_TOKEN is not set.
const f = (
  slug: string,
  title: string,
  year: number,
  runtime: number,
  overview: string,
  hasStill = false,
): Film => ({
  id: slug,
  title,
  year,
  runtime,
  overview,
  tagline: "",
  poster: `/sample/${slug}.jpg`,
  backdrop: hasStill ? `/sample/still-${slug}.jpg` : null,
  thumb: hasStill ? `/sample/still-${slug}.jpg` : null,
  logo: null,
});

const kid = f("the-kid", "The Kid", 1921, 68, "A tramp raises an abandoned child. Years later, the authorities try to take the boy away.", true);
const sherlock = f("sherlock-jr", "Sherlock Jr.", 1924, 45, "A projectionist who dreams of being a great detective falls asleep and steps into the film he is showing.", true);
const general = f("the-general", "The General", 1926, 78, "When Union spies steal his locomotive, a Southern engineer chases it across enemy lines.", true);
const girlFriday = f("his-girl-friday", "His Girl Friday", 1940, 92, "A newspaper editor tries to win back his ex-wife and star reporter before she remarries.", true);
const metropolis = f("metropolis", "Metropolis", 1927, 153, "In a city of towers above and workers below, a rich man's son crosses the divide.", true);
const nosferatu = f("nosferatu", "Nosferatu", 1922, 94, "A real-estate clerk travels to a Transylvanian castle, and a vampire follows him home.", true);
const safety = f("safety-last", "Safety Last!", 1923, 70, "A country boy in the big city fakes a career and ends up climbing a skyscraper.");
const gold = f("gold-rush", "The Gold Rush", 1925, 95, "A lone prospector heads north for gold and finds hunger, danger and love.");
const charade = f("charade", "Charade", 1963, 113, "A widow in Paris is hunted by men who want her husband's hidden fortune.");
const sunrise = f("sunrise", "Sunrise", 1927, 94, "A farmer is tempted to drown his wife, then wins her back over one day in the city.");
const caligari = f("caligari", "The Cabinet of Dr. Caligari", 1920, 76, "A hypnotist and his sleepwalker are linked to a series of murders in a small town.");
const living = f("night-living-dead", "Night of the Living Dead", 1968, 96, "Strangers barricade themselves in a farmhouse as the dead begin to walk.");
const detour = f("detour", "Detour", 1945, 68, "A hitchhiker crossing the country is pulled into a death he did not plan.");

const moods: Record<MoodKey, Film[]> = {
  cozy: [kid, gold, sherlock, safety, girlFriday, sunrise, charade],
  lively: [sherlock, safety, general, girlFriday, gold, kid, charade],
  romantic: [girlFriday, sunrise, charade, gold, kid, safety],
  thoughtful: [metropolis, sunrise, caligari, kid, nosferatu, gold],
  tense: [general, detour, living, nosferatu, caligari, charade],
  eerie: [nosferatu, caligari, living, metropolis, detour],
};

export const sampleHome: Home = {
  source: "sample",
  picks: [kid, sherlock, general, girlFriday, metropolis, nosferatu],
  trending: [safety, kid, sherlock, general, gold, girlFriday, charade, sunrise, metropolis, caligari, nosferatu, living, detour],
  moods,
};

const all: Film[] = [kid, sherlock, general, girlFriday, metropolis, nosferatu, safety, gold, charade, sunrise, caligari, living, detour];

type D = Omit<FilmDetail, keyof Film | "similar" | "availability" | "directors" | "cast"> & { directors: string[]; cast: { name: string; role: string }[] };
const slug = (n: string) => n.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const p = (name: string, role: string) => ({ name, role });
const details: Record<string, D> = {
  "the-kid": { genres: ["Comedy", "Drama", "Family"], directors: ["Charles Chaplin"], cast: [p("Charles Chaplin", "The Tramp"), p("Jackie Coogan", "The Kid"), p("Edna Purviance", "The Mother"), p("Carl Miller", "The Artist"), p("Tom Wilson", "The Policeman")], score: 8.2, votes: 12481, certification: "G", releaseDate: "1921", language: "Silent", countries: ["United States"], moods: ["cozy", "lively"] },
  "sherlock-jr": { genres: ["Comedy", "Fantasy", "Romance"], directors: ["Buster Keaton"], cast: [p("Buster Keaton", "The Projectionist"), p("Kathryn McGuire", "The Girl"), p("Joe Keaton", "The Girl's Father"), p("Ward Crane", "The Rival"), p("Erwin Connelly", "The Handyman")], score: 8.1, votes: 9120, certification: "G", releaseDate: "1924", language: "Silent", countries: ["United States"], moods: ["lively", "cozy"] },
  "the-general": { genres: ["Action", "Adventure", "Comedy", "War"], directors: ["Buster Keaton", "Clyde Bruckman"], cast: [p("Buster Keaton", "Johnnie Gray"), p("Marion Mack", "Annabelle Lee"), p("Glen Cavender", "Captain Anderson"), p("Jim Farley", "General Thatcher")], score: 8.1, votes: 11340, certification: "G", releaseDate: "1926", language: "Silent", countries: ["United States"], moods: ["lively", "tense"] },
  "his-girl-friday": { genres: ["Comedy", "Romance"], directors: ["Howard Hawks"], cast: [p("Cary Grant", "Walter Burns"), p("Rosalind Russell", "Hildy Johnson"), p("Ralph Bellamy", "Bruce Baldwin"), p("Gene Lockhart", "Sheriff Hartwell"), p("Porter Hall", "Murphy")], score: 7.9, votes: 7450, certification: "G", releaseDate: "1940", language: "English", countries: ["United States"], moods: ["lively", "romantic"] },
  metropolis: { genres: ["Science Fiction", "Drama"], directors: ["Fritz Lang"], cast: [p("Alfred Abel", "Joh Fredersen"), p("Gustav Fr\u00f6hlich", "Freder"), p("Brigitte Helm", "Maria"), p("Rudolf Klein-Rogge", "Rotwang"), p("Fritz Rasp", "The Thin Man")], score: 8.1, votes: 6880, certification: "PG", releaseDate: "1927", language: "Silent", countries: ["Germany"], moods: ["thoughtful"] },
  nosferatu: { genres: ["Horror", "Fantasy"], directors: ["F. W. Murnau"], cast: [p("Max Schreck", "Count Orlok"), p("Gustav von Wangenheim", "Hutter"), p("Greta Schr\u00f6der", "Ellen"), p("Alexander Granach", "Knock"), p("Georg H. Schnell", "Harding")], score: 7.9, votes: 4930, certification: "PG", releaseDate: "1922", language: "Silent", countries: ["Germany"], moods: ["eerie"] },
  "safety-last": { genres: ["Comedy", "Romance"], directors: ["Fred C. Newmeyer", "Sam Taylor"], cast: [p("Harold Lloyd", "The Boy"), p("Mildred Davis", "The Girl"), p("Bill Strother", "The Pal"), p("Noah Young", "The Law")], score: 8.0, votes: 3920, certification: "G", releaseDate: "1923", language: "Silent", countries: ["United States"], moods: ["lively"] },
  "gold-rush": { genres: ["Comedy", "Adventure", "Drama"], directors: ["Charles Chaplin"], cast: [p("Charles Chaplin", "The Lone Prospector"), p("Mack Swain", "Big Jim McKay"), p("Tom Murray", "Black Larsen"), p("Georgia Hale", "Georgia")], score: 8.1, votes: 8260, certification: "G", releaseDate: "1925", language: "Silent", countries: ["United States"], moods: ["cozy", "lively"] },
  charade: { genres: ["Comedy", "Mystery", "Romance", "Thriller"], directors: ["Stanley Donen"], cast: [p("Cary Grant", "Peter Joshua"), p("Audrey Hepburn", "Regina Lampert"), p("Walter Matthau", "Hamilton Bartholomew"), p("James Coburn", "Tex Panthollow"), p("George Kennedy", "Herman Scobie")], score: 7.9, votes: 5610, certification: "PG", releaseDate: "1963", language: "English", countries: ["United States"], moods: ["romantic", "tense"] },
  sunrise: { genres: ["Drama", "Romance"], directors: ["F. W. Murnau"], cast: [p("George O'Brien", "The Man"), p("Janet Gaynor", "The Wife"), p("Margaret Livingston", "The Woman from the City")], score: 8.1, votes: 2780, certification: "G", releaseDate: "1927", language: "Silent", countries: ["United States"], moods: ["romantic", "thoughtful"] },
  caligari: { genres: ["Horror", "Mystery"], directors: ["Robert Wiene"], cast: [p("Werner Krauss", "Dr. Caligari"), p("Conrad Veidt", "Cesare"), p("Friedrich Feher", "Francis"), p("Lil Dagover", "Jane")], score: 8.0, votes: 3340, certification: "PG", releaseDate: "1920", language: "Silent", countries: ["Germany"], moods: ["eerie", "thoughtful"] },
  "night-living-dead": { genres: ["Horror"], directors: ["George A. Romero"], cast: [p("Duane Jones", "Ben"), p("Judith O'Dea", "Barbra"), p("Karl Hardman", "Harry Cooper"), p("Marilyn Eastman", "Helen Cooper")], score: 7.8, votes: 6420, certification: "R", releaseDate: "1968", language: "English", countries: ["United States"], moods: ["tense", "eerie"] },
  detour: { genres: ["Crime", "Drama", "Thriller"], directors: ["Edgar G. Ulmer"], cast: [p("Tom Neal", "Al Roberts"), p("Ann Savage", "Vera"), p("Claudia Drake", "Sue")], score: 7.3, votes: 1210, certification: "PG", releaseDate: "1945", language: "English", countries: ["United States"], moods: ["tense"] },
};

export function sampleDetail(id: string): FilmDetail | null {
  const film = all.find((f) => f.id === id);
  if (!film) return null;
  const d = details[id];
  const similar = all.filter((f) => f.id !== id && details[f.id].moods.some((m) => d.moods.includes(m))).slice(0, 8);
  return {
    ...film,
    ...d,
    directors: d.directors.map((name) => ({ id: slug(name), name })),
    cast: d.cast.map((c) => ({ ...c, id: slug(c.name) })),
    similar,
    availability: sampleAvailability(id),
  };
}

export function sampleFilms(): FilmDetail[] {
  return all.map((f) => sampleDetail(f.id)!);
}

const pv = (id: number, name: string): Provider => ({ id, name, logo: null });
export const SAMPLE_PROVIDERS: Provider[] = [
  pv(8, "Netflix"), pv(9, "Prime Video"), pv(337, "Disney+"), pv(350, "Apple TV+"), pv(230, "Crave"), pv(531, "Paramount+"),
  pv(2336, "JioHotstar"), pv(232, "ZEE5"), pv(237, "SonyLIV"), pv(73, "Tubi"), pv(538, "Plex"), pv(212, "Hoopla"),
  pv(11, "MUBI"), pv(258, "Criterion Channel"), pv(192, "YouTube"), pv(2, "Apple TV"),
];

// Illustrative availability for the sample films (not real offers). Deterministic per film.
function sampleAvailability(id: string): Record<string, RegionAvailability> {
  const h = Array.from(id).reduce((a, c) => a + c.charCodeAt(0), 0);
  const pick = (ids: number[], n: number) => Array.from({ length: n }, (_, i) => ids[(h + i) % ids.length]).filter((x, i, a) => a.indexOf(x) === i);
  const by = (ids: number[]) => ids.map((i) => SAMPLE_PROVIDERS.find((p) => p.id === i)!);
  const a: RegionAvailability = {
    flatrate: by(pick([9, 258, 11, 212, 230], 1 + (h % 2))),
    free: by(h % 3 === 0 ? [192] : []),
    ads: by(pick([538, 73], 1 + (h % 2))),
    rent: by([2, 192]),
    buy: by(h % 2 ? [2] : []),
  };
  return Object.fromEntries(REGIONS.map((r) => [r.code, a]));
}

export function samplePerson(id: string): PersonDetail | null {
  const films: PersonDetail["films"] = [];
  let name = "";
  for (const f of all) {
    const d = details[f.id];
    const dir = d.directors.find((n) => slug(n) === id);
    const act = d.cast.find((c) => slug(c.name) === id);
    name = dir ?? act?.name ?? name;
    if (dir) films.push({ ...f, job: "Director" });
    else if (act) films.push({ ...f, job: act.role });
  }
  if (!films.length) return null;
  const directed = films.some((f) => f.job === "Director");
  return {
    id,
    name,
    photo: null,
    known: directed ? "Directing" : "Acting",
    bio: "Sample data has no biography. Connect TMDB to see one here.",
    films: films.sort((a, b) => a.year - b.year),
    source: "sample",
  };
}

const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * 864e5).toISOString().slice(0, 10);

// Illustrative release dates so New / Coming soon has something to show without TMDB. Not real releases.
export function sampleNew(region: string, providers: number[]): NewFilms {
  const dated = all.map((f, i) => ({ ...f, date: i < 5 ? iso(-(i * 5 + 2)) : i < 11 ? iso((i - 4) * 11) : iso(-(40 + i * 7)) }));
  const out = (f: Film & { date: string }) => f.date <= iso(0);
  const landed = dated.filter(out).filter((f) => {
    const a = details[f.id] && sampleAvailability(f.id)[region];
    return !!a && [...a.flatrate, ...a.free, ...a.ads].some((x) => providers.includes(x.id));
  });
  return {
    source: "sample",
    nowPlaying: dated.slice(0, 5),
    upcoming: dated.slice(5, 11).sort((a, b) => a.date.localeCompare(b.date)),
    landed: providers.length ? landed : [],
  };
}
