// Smoke-tests every TMDB endpoint the app uses. Run: npm run check:tmdb (needs TMDB_READ_TOKEN in .env.local)
const token = process.env.TMDB_READ_TOKEN;
if (!token) {
  console.error("TMDB_READ_TOKEN is not set. Copy .env.example to .env.local and add your read access token.");
  process.exit(1);
}

const get = async (path, params = {}) => {
  const url = new URL(`https://api.themoviedb.org/3${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, accept: "application/json" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
};

const checks = [
  ["trending (Discover hero)", () => get("/trending/movie/week"), (d) => d.results.length > 0 && d.results[0].poster_path !== undefined],
  ["discover by mood genres", () => get("/discover/movie", { with_genres: "10751|35", sort_by: "popularity.desc" }), (d) => d.results.length > 0],
  ["film detail + credits, images, similar, release dates, watch providers", () => get("/movie/603", { append_to_response: "credits,images,similar,release_dates,watch/providers" }),
    (d) => d.credits.cast.length > 0 && d.credits.cast[0].id && d.credits.crew.some((c) => c.job === "Director") && "watch/providers" in d && d.release_dates.results.length > 0],
  ["provider list for Canada", () => get("/watch/providers/movie", { watch_region: "CA" }), (d) => d.results.length > 0 && d.results[0].display_priorities !== undefined],
  ["discover on my services", () => get("/discover/movie", { watch_region: "CA", with_watch_providers: "8|9", with_watch_monetization_types: "flatrate|free|ads" }), (d) => d.results.length > 0],
  ["now playing (Canada)", () => get("/movie/now_playing", { region: "CA" }), (d) => d.results.length > 0],
  ["upcoming (Canada)", () => get("/movie/upcoming", { region: "CA" }), (d) => Array.isArray(d.results)],
  ["person + movie credits", () => get("/person/525", { append_to_response: "movie_credits" }), (d) => d.name && d.movie_credits.crew.length > 0],
  ["text search", () => get("/search/movie", { query: "inception" }), (d) => d.results.length > 0],
];

let failed = 0;
for (const [name, run, ok] of checks) {
  try {
    const pass = ok(await run());
    if (!pass) failed++;
    console.log(`${pass ? "ok  " : "FAIL"} ${name}${pass ? "" : ": response shape is not what the app expects"}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name}: ${e.message}`);
  }
}
process.exit(failed ? 1 : 0);
