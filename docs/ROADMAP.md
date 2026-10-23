# Roadmap: what is incomplete and where to start

Written 2026-10-22, after M0 and M1 and during M2. Today the catalogue is real (about 11,000 English and Hindi films in Postgres, being tagged with moods) but everything a *person* does is not: it lives in one browser's localStorage, nothing learns from it, and only movies exist, not series.

## Where data lives today and where it should live

| Data | Today | Target |
|---|---|---|
| Films, people, streaming availability, release dates, mood tags, embeddings | Postgres in local Docker (`api/`). Not deployed; the live site shows 13 sample films | Postgres on Supabase, served by the API on Fly.io or Railway |
| Library, lists, verdicts, reminders, settings, onboarding answers | Browser localStorage only. Lost when the browser is cleared; not shared across devices | Postgres, per user, behind sign-in |
| Taste summary | Computed in the browser from localStorage | Computed on the server from interaction events |
| Recommendations | None personal. Discover is the same for everyone | Feed built from the user's taste (SPEC 6 and 7) |

## Gaps by area

**1. Accounts and identity** (not started). Sign up and sign in (Supabase Auth, email and password), profile (name, avatar, country, languages), sign out, delete account, export my data. First sign-in must merge what is already in the browser, so nobody loses a watchlist. Chat, search and film pages stay usable signed out.

**2. Server-side user data** (tables `app_user`, `interaction`, `user_taste` exist; the rest does not). Needs: watch status per title, verdict and rating, watchlist, named lists and their items, reminders, services and country, language preferences. Everything keyed by (media type, TMDB id) so series fit later without rework.

**3. Onboarding** (screens exist, but save to the browser and ask too little). Should ask: country, services, languages (Hindi, English, both), films and series you love, moods or genres you like, and what you never want. Answers become the first taste profile (cold start, SPEC 6.5), and the user sees an immediate, visibly personal Discover.

**4. Feedback and personalisation** (nothing yet uses feedback). Loved, Not for me, Not right now, Watched, rated, saved: each is an event with a weight. Events update a taste profile (favourite moods, genres, languages, directors, a taste vector). Every card needs the feedback buttons and an undo, a "Why am I seeing this?" line, and a profile page where the user can see, correct and reset what we inferred. This is what makes recommendations improve; it needs M2 embeddings.

**5. Feed (Discover for a person).** Sections: In the mood for, For your taste, Because you liked X, Your kind of genre, Something different, Hidden gems, New for you, Continue watching, Up next. Signed-out users get editorial sections only.

**6. Series and episode tracking** (not in scope so far; the spec says movies only). What it takes: series, season and episode tables, ingested from TMDB's TV endpoints (episodes fetched when a user adds a series, not for the whole catalogue); a per-episode watched flag; derived status (not started, watching, caught up, completed, dropped); a series page with season tabs and episode checkboxes, "mark season watched", "mark all up to here"; Continue watching and Up next rows; next-episode air dates and a calendar; where-to-watch for series; mood tags and embeddings for series. This is a milestone of its own, roughly the size of M1 plus half of M4.

**7. Watch status screens.** Library today is Watchlist, Lists, Reminders, Loved, Watched, Taste. Missing: a status board (Plan to watch, Watching, Completed, Dropped), progress for series, history by date, filters, and bulk edit.

**8. Notifications.** Reminders are local only. Real ones need a backend job and an email provider: coming-soon reminders, now streaming on your service, new episode, price or availability changes. Plus a settings screen for what to receive.

**9. Discovery screens still missing.** Genre and decade browse, curated and editorial lists, language hubs (Hindi cinema), franchise and collection pages, trailers, a mood quiz, "more like this" entry from search, people search, filters by service and runtime on one page.

**10. Chat (M3).** Claude turns a sentence into filters and a feel description; the catalogue and plain ranking code find films; Claude writes one grounded sentence each. Works signed out; rate limited; spend capped.

**11. Platform.** Deploy the API and Postgres (the live site cannot use any of this until then), secrets, CI and CD, backups, error tracking, rate limits, spend caps on the LLM keys, privacy-friendly analytics, and legal pages (privacy policy, terms, TMDB and JustWatch attribution with TMDB's logo, cookie notice).

**12. Quality.** An evaluation harness for chat and recommendations (golden questions, persona lift test), end-to-end browser tests, an accessibility pass, mobile and tablet layouts, a PWA.

**13. Later, not v1.** Public profiles and shared lists, friends, reviews and comments, group "what should we watch" sessions, a Hindi interface.

## Where to start (dependency order)

1. **Finish M2** (running): tags and embeddings for all films, similar films, vibe search.
2. **M3 chat.** Independent of accounts, the headline feature, and needs only the keys already added.
3. **Deploy the backend** (Supabase, Fly or Railway, Vercel env vars) so the public site runs on the real catalogue and chat, and so accounts have somewhere to live.
4. **M4 accounts and server-side user data**, including the localStorage merge and the feedback buttons everywhere. Supabase Auth: needs the project URL and publishable key.
5. **M5 personalisation and feed**, onboarding v2 feeding the taste profile, taste editor, "why this".
6. **M6 series and episode tracking**, with notifications built on the same jobs.
7. **Polish and launch:** mobile, accessibility, evaluation, legal pages, monitoring.

Why this order: everything personal depends on accounts, accounts need a hosted backend, and personalisation needs both plus the embeddings. Chat is the one big feature that depends on none of them, so it goes first and gives the project a working, public headline feature sooner.

## Decisions needed

- **Series in v1?** Recommended: yes, but after movies are personalised (step 6), and design the user tables for it now.
- **Auth provider:** decided: Supabase Auth (email and password), which also sends the confirmation and reset emails. Still to add: your own SMTP so real users can receive them, and social sign-in if wanted.
- **Hosting for the API:** Fly.io or Railway (both fine; Fly has an always-on option), Supabase for Postgres and sign-in.
