# Vision: what Rolling Now becomes (draft, 2026-12-02)

Positioning in one line: **JustWatch tells you where, Letterboxd and Moctale tell you what others think, Rolling Now tells you what fits tonight, how it feels and how it sounds.**

This is a plan, not a promise. Section 1 says how much of it rests on evidence.

## 0. The product in one scene (owner's brief, 2026-12-02)

You get home tired and want something to watch *now*. Rolling Now should be the first place you open, and the home for anyone who loves films. Three jobs, in this order:

1. **Decide.** Open the app and within about 20 seconds have one confident pick plus two alternates, with the reason and where it streams on your services. It learns from every like, dislike, skip and rating: genres, moods, languages, people, what you finished and what you dropped.
2. **Track.** One honest record of what you have seen, what you haven't, and what is underway: movies, series, seasons, episodes, rewatches, with dates.
3. **Belong.** Follow the things you care about and the people you trust: actors, directors, writers, producers, studios, big franchises (Marvel, DC, Harry Potter), series (Stranger Things), and friends. Know when something you follow is in theatres, has a trailer, or has landed on your service.

The jukebox, honest availability and spoiler safety (section 2) are what make it better than the apps people use now; the three jobs are why they come back every evening.

### What the code has today against those jobs

| Job | Have | Missing |
|---|---|---|
| Decide | Chat guide, taste model, "Made for you", preferences, "why this" | A "Tonight" home that resolves in one screen; learning from skips and finished-vs-dropped; the evening-context inputs (time, energy, who is watching) |
| Track | Movie library: saved, seen, verdict, rating, lists, reminders | A watching state; series, seasons, episodes; diary dates and rewatches; "Continue watching" and "Up next" |
| Belong | Shareable film and list links, person pages | Any follow concept; friends; activity; notifications. No `follow` code exists in the api or web today |

Data gap for following: the ingest stores only directors and the top 10 cast (`api/src/ingest/mapper.ts` drops writers, producers and composers) and has no tables for production companies, collections or TV series. All of those exist in TMDB, so they need to be added to the ingest, not found elsewhere. Note that TMDB's "collection" only groups direct sequels; cross-film universes (Marvel, DC) will likely need editor-made "universe" entries, which I have not checked in TMDB's data.

### Tracking model

- **Status per title:** Planned, Watching, Seen, Paused, Dropped. Series status is derived from episode flags (not started, watching, caught up, completed).
- **Series:** series, season and episode rows; episodes are fetched when someone adds a series, not for the whole catalogue. "Mark season seen" and "mark everything up to here".
- **Diary:** each viewing is a dated entry, so rewatches and "this year" stats work.
- **Honest limit:** streaming services give us no watch history, so progress is self-reported (one tap), with import from Letterboxd or Trakt exports instead of a live connection. Say this in the UI; never imply we know what you watched on Netflix.

### Counting views ("how many times have you watched it?")

A tap on a provider's Play or Watch button only proves intent: the person may not finish, may watch on a TV, or may close the tab. So a click is **not** logged as a view. It starts a prompt instead:

1. Tapping Play opens the service and marks the title **Watching** (a soft state that expires after the runtime plus 3 hours).
2. When the person returns, or opens the app next, show one line: "Did you watch Rockstar?" with **Finished**, **Still watching**, **Not tonight**.
3. **Finished** creates a dated `watch_entry`. The view count is the number of Finished entries; "Watched again" on a seen film adds another.
4. The Seen switch on the film page and the cinema ("Saw it in theatres") remain direct ways to log, since many viewings never go through a click-out.

Why this beats counting clicks: it is accurate, costs one tap, and the prompt doubles as the moment to ask for a verdict, which feeds the taste model. Better automatic signals (browser-extension scrobbling, Letterboxd or Trakt import) can be added later; check each service's terms before relying on them. Deep links that open the streaming app directly depend on each provider's link format; TMDB's availability link goes through a JustWatch page, so test it per service before promising "opens the app".

### Friends seeing what you watch

- Friends see **Watched** (with verdict and date) and **Watching** for people who follow each other or whose profile allows it.
- **Privacy is per title:** default to the profile level, with a "Keep private" toggle on any entry, because what people watch is personal.
- "Watching now" shows only if the person turned on live status, only while the Watching state is active, and never for private entries.
- Friends' rows: "Asha is watching Dark (S2 E4)", "Ravi finished Rockstar: Unforgettable". Tapping opens the film with a "Watch together" shortcut.

> **Superseded:** the follow, friends and tables sections below are replaced by [SOCIAL-DESIGN.md](SOCIAL-DESIGN.md). Following people is now approval-based.

### Follow model (works like Instagram, for things as well as people)

- **What can be followed:** person (any credited role), studio or production company, franchise or universe, series, and another user.
- **What a follow does:** adds a "New from what you follow" row to Discover; sends opt-in alerts (new trailer, release date set, in theatres near you, now on your service, new episode); adds dated items to a release calendar. It also feeds the taste model as a weak positive signal.
- **Follow is one-way and cheap** (a single heart-style button on every person, studio, franchise and series page), with one switch per followed thing for alerts.

### Friends, in stages

1. **Light:** a handle and a profile with three privacy levels (private, friends, public; default private). Follow a friend one-way. Row of "friends' recent picks" with their verdict. Taste match between two people. Shared lists (already built).
2. **Together:** pick a film as a group (each answers three questions, we find the overlap); reactions to a film after watching.
3. **Community:** comments, reviews, clubs. Only after 1 and 2 work, because moderation is the real cost.

Needs from day one of any social feature: block and report, delete-my-data that also removes what friends see, a privacy policy, and no exposing of a person's library to others unless they chose it.

### Tables to add

- `follow (user_id, target_type {person, company, franchise, series, user}, target_id, notify boolean, created_at)`
- `company`, `movie_company`, `collection`, `movie_collection`, `universe` (editor-made) and `universe_member`
- `series`, `season`, `episode`; `episode_watch (user_id, episode_id, watched_at)`
- `watch_entry (user_id, media_type, media_id, status, started_at, finished_at, rewatch_n)`
- `notification (user_id, kind, target, payload, created_at, read_at)` plus an email or push sender job
- `user_profile (user_id, handle, visibility, bio)` and `friend_edge`, `block`, `report`

Existing `movie_person.role` only allows cast and director; extend it to writer, producer and composer (composer also connects people to the jukebox).

## 1. What the research found (and how thin it is)

Found, with sources in the chat summary:

- **Wrong or stale "where to watch".** Trustpilot, Trakt and TMDB forum users report titles listed on services that don't have them, wrong country data, and rental options that don't exist. Listings lag real licence changes.
- **Choice overload.** Several articles describe discovery as slow and engagement-driven, with taste narrowing into a "corridor". Most of those are marketing pages from competing apps, so the framing is promotional and the statistics are unverified.
- **Letterboxd gaps.** Requests for TV and series tracking, private notes on a film, better list filtering and tagging people in comments.
- **Moctale** (per one fan blog from Aug 2025, nine months old): India-focused, a four-tier "Meter" (Skip, Time Pass, Go for It, Perfection), spoiler-blur on reviews, clubs, series support, subscription filter. Follow and episode tracking were "coming soon". Nothing about music.
- **Soundtrack lookup is scattered.** Guides point people to Tunefind, WhatSong, Shazam and Reddit threads; they note soundtrack albums don't match what plays on screen (licensed pop songs, covers, score cues). Tunefind is active but is a separate site, not inside a film page.
- **Bollywood music is fragile on streaming.** Spotify removed Zee Music's catalogue in March 2023 after a licence dispute. A jukebox that depends on one provider will break.
- **Spotify's API is restricted.** Since late 2024, new and development-mode apps lost recommendations, audio features and related-artist endpoints; from February 2026 development mode needs the owner on Premium with few test users. Don't build the jukebox on Spotify's API.

**Not found:** no forum thread of fans saying "I wish my movie site had a jukebox". The jukebox is a product bet backed by indirect evidence (people do hunt for scene songs across several tools), not a documented complaint. Validate it with a prototype before building the big version. Gaps in my research: the Reddit thread and Moctale's App Store page could not be read, and I found no Moctale user complaints.

## 2. Features nobody (found) offers together

Ranked by how much they differentiate and how cheap they are.

1. **Film Jukebox.** On every film page: the songs and score cues, each tagged with its scene and moment ("opening chase", "end credits"), play or open in the listener's own app. Includes a "Play the film's mood" button that queues the soundtrack. For Hindi films this is the heart of the experience, since songs carry the film.
2. **Sound-of-the-film search.** Ask "something that sounds like Rockstar" or hum-adjacent descriptions ("slow, rainy, guitar") and get films by soundtrack feel. Needs the soundtrack embeddings in section 5.
3. **Honest availability.** Every "where to watch" row shows when it was last verified and how sure we are, with a "wrong? tell us" button that feeds corrections back. This attacks the single most documented complaint.
4. **Tonight mode.** Pick time available, energy, who is watching, language; get three films, not a library. Ends decision fatigue; we already have chat and preferences to build on.
5. **Spoiler-safe everything.** Reviews, plot lines and "why this" hidden behind a blur by default, per-film toggle, and a "watched it" switch that reveals them.
6. **Content advisory by dimension**, not just a certificate: violence, language, intimacy, scares, intensity. Certificates already exist in the data; the rest needs tagging.
7. **Private notes** on any film (Letterboxd's most requested gap), plus a "what I felt" one-tap reaction after watching.
8. **Series and episode tracking** (Moctale and Letterboxd both lack or lack it fully); a large milestone, see ROADMAP.md item 6.
9. **Watch together**: two to four people each answer three questions, we find the overlap. Later.

Avoid copying Moctale's four-tier Meter. Our four-step verdict (Not for me, Fine, Worth it, Unforgettable) is already close; keep ours and make it distinct.

## 3. Screen and motion principles (desktop and mobile)

- **One layout system, two shells.** Same components, two arrangements. Desktop uses a floating pill nav and side panels. Mobile uses a bottom tab bar (Discover, Ask, Jukebox, Library, Search) and bottom sheets. Breakpoint at 768px; design mobile first.
- **Every tap has a defined result.** Each screen below states what appears, what hides, what stays and how it moves. If a transition isn't specified, it doesn't ship.
- **Motion budget.** 150 to 250 ms for state changes, up to 400 ms for the film "dive"; one easing curve; opacity and transform only (no layout animation); respect reduced motion (already in Settings).
- **Persistent mini-player** once music starts: it stays across every page and never covers the primary action.
- **Touch targets** at least 44px; nothing hover-only (already a rule); safe-area padding on mobile.

## 4. Screen-by-screen behaviour

### Discover
- Mobile: full-bleed featured film, mood chips pinned under the status bar on scroll, rows of posters swipe sideways. Desktop: same, with the floating pill.
- Tap a poster: the poster expands into the film page (shared-element dive, 400 ms). The nav hides; the back arrow fades in. The previous scroll position is kept so Back returns exactly.
- Long-press a poster (mobile) or hover (desktop, with a tap fallback): quick actions sheet: Save, Seen, Play soundtrack.

### Film page
- Order top to bottom: picture and title, one action row (Seen switch, heart, Save to, Share), Where to watch (with "verified 2 days ago"), Jukebox, How it feels, Cast, More like this.
- Tap "Play trailer": a full-screen player slides up from the bottom (mobile) or opens centred (desktop); the page dims and keeps its place. Close returns to the same spot.
- Tap a song in the Jukebox: the mini-player slides up from the bottom, the row shows a playing indicator, and the rest of the page stays still. Tap the mini-player to open the full player sheet (cover, scene note, other songs, "open in" buttons).
- Tap "Where to watch" provider: opens the service in a new tab; nothing on our page changes.

### Jukebox (new, own tab and per-film section)
- Per-film section: up to five featured songs, "See all N" opens a bottom sheet (mobile) or a right-hand drawer (desktop).
- Own tab: soundtracks to browse by mood, language, decade; "Songs from films you saved".
- Each row: title, artist, scene tag, a play or "open in" control. Never show a play button that can't play; if no provider has it, show the song as a listing with a search link.

### Ask
- Mobile: full-screen chat, input fixed above the keyboard; results appear as cards stacked under each reply. Desktop: chat left, results right.
- Tap a result card: opens the film page; Back returns to the chat with scroll preserved. The input stays focused only if the user was typing.
- Suggested replies (already built) appear as chips; tapping one fills and sends.

### Search
- Mobile: the search field expands from the tab bar to a full-screen overlay; filters live in a bottom sheet with a count on the Apply button. Desktop: the pill morphs into a search bar (existing).

### Library
- Tabs (Watchlist, Seen, Lists, Reminders, Taste). Swipe row left to remove (with Undo toast), right to mark Seen. Desktop shows the same actions on hover and focus plus a menu.

## 5. Data and algorithm additions

New tables (plain SQL migrations, same style as `api/migrations`):

- `track (id, title, artist, album, year, isrc, musicbrainz_id, duration_s)`
- `movie_track (movie_id, track_id, kind {song, score, credits}, scene_note, at_seconds nullable, source {official_album, community, editor}, confidence, submitted_by nullable, verified boolean)`
- `track_link (track_id, provider {youtube, apple, spotify, saavn, other}, url, checked_at, ok)` so we know which links are alive and can offer several providers per song.
- `track_embedding (track_id, embedding vector)` for sound-of-the-film search, built from tags (genre, tempo, mood, language) rather than audio, to avoid hosting or analysing copyrighted audio.
- `availability_report (movie_id, region, provider_id, reported_ok boolean, user_id, created_at)` for the honest-availability loop.
- `movie_advisory (movie_id, violence, language, intimacy, scares, intensity, source, confidence)` tagged like `movie_tag`.

Ranking changes (keep the rule: the catalogue is the source of truth, ranking is plain code):

- Add a **sound term** to the ranker: similarity between a film's soundtrack tags and the person's liked soundtracks.
- Availability score: weight a provider row by recency of verification and by user reports; show the confidence, never hide it.
- "Tonight" ranking: hard filters first (time, language, advisory), then taste, then a small serendipity quota so results don't narrow into a corridor.

## 6. Where the soundtrack data comes from (to verify before committing)

| Source | Use | Risk |
|---|---|---|
| MusicBrainz and Wikidata (open) | Track identity, soundtrack albums linked to films, ISRC | Coverage of Hindi and recent films is uneven; check a sample of 50 films first |
| TMDB | Nothing for music | Confirmed gap |
| Streaming embeds (YouTube, Apple Music, JioSaavn, Spotify) | Playback in the listener's own account, via embed or deep link | Terms and embed rules differ; availability changes (see Zee Music); Spotify API is restricted |
| Community submissions | Scene notes and cues no database has | Needs moderation, a source field and a "verified" state; start with editor-only |
| Tunefind | Reference only | Don't scrape; ask for a licence if it matters |

Rules: we **link or embed, we never host audio**; every song carries its source and confidence; community entries are labelled until verified.

## 7. Order of work

Revised after the owner's brief in section 0: the three jobs (Decide, Track, Belong) come first because they are why people return daily; the jukebox is the differentiator layered on top and can be prototyped alongside.

1. **Responsive pass** on Discover, film page, Ask and Library (screen rules above), plus **legal pages and SMTP**. Nothing else is credible on a phone without this.
2. **Decide:** the "Tonight" home (one pick, two alternates, resume row), learning from skips and drops, evening-context inputs. Honest availability (verified-at, report button) goes in here.
3. **Track, movies first:** the Watching status, diary dates, rewatches, "Continue watching".
4. **Follow:** extend the ingest (crew roles, companies, collections, universes), then follow buttons, the "New from what you follow" row, and opt-in alerts. In-theatres alerts reuse the showtimes already built.
5. **Jukebox prototype** on 50 films (20 Hindi, 30 English) in parallel with 3 or 4; show it to ten people before building it out.
6. **Series tracking** (series, seasons, episodes, up next). A milestone of its own.
7. **Friends, light stage:** handle, privacy levels, follow a friend, friends' picks row, taste match.
8. **Sound-of-the-film search**, advisory tags, watch together; community features only after that.

## 8. Risks

- **Licensing and terms:** TMDB's free terms are non-commercial; streaming embeds have their own rules. Re-read before launch.
- **Data effort:** soundtrack coverage by scene is manual work; scope it to popular films first.
- **Scope:** this list is larger than one person can build well. The prototype in step 1 decides whether the jukebox earns its place.
