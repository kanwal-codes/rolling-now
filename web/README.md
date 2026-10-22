# Rolling Now (web)

AI-assisted movie discovery. Say what you feel like watching, get real films, and see where to watch them. This is the Next.js app; the full product and architecture are in [`../SPEC.md`](../SPEC.md).

## Status

Desktop web prototype. It runs on live TMDB data when `TMDB_READ_TOKEN` is set and on 13 public-domain sample films when it is not. There is no backend yet, so your library, lists, reminders and settings live in the browser (`localStorage`). Ask uses keyword rules, not an LLM yet. See SPEC section 14 for the roadmap.

## Run it

```bash
npm install
cp .env.example .env.local   # add your TMDB read access token (optional)
npm run dev                  # http://localhost:3000
```

Get a free token at themoviedb.org (Settings, API, "API Read Access Token"). Then check every endpoint the app uses:

```bash
npm run check:tmdb
```

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` | Production build |
| `npm run lint` | ESLint (kept at zero errors and warnings) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run check:tmdb` | Smoke-tests the TMDB endpoints used |

## Layout

```
src/app/(main)/   pages with the floating nav: Discover, New, Ask, Search, Library, Services, Profile, Settings, Person
src/app/film/     direct film pages (the in-app version is an overlay)
src/app/taste, welcome, not-found, error
src/components/   UI; film-view is the film page, film-provider drives the dive overlay
src/lib/          data (films, detail, search, upcoming, person, providers), sample data, client stores (library, collections, settings)
```

Next.js here is v16 with Cache Components; read `node_modules/next/dist/docs/` before changing routing or caching (see `AGENTS.md`).

## Data and attribution

Film data is from TMDB. Streaming availability is from JustWatch through TMDB. This product is not endorsed or certified by TMDB. Sample posters are public-domain films from Wikimedia Commons.
