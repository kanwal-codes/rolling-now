# Discover for a visitor who is not signed in: plan and status (2026-12-03)

**Status: phases 1 to 6 are built in `web/` and `api/`. Not committed, not deployed.** Checked against a local copy of the catalogue (synced 2026-10-22) with the AI keys blank, at 375, 768 and 1440 px.

- Deploy the API before the web app: Top 10 and the popularity order need it. Against the old API the page shows "Trending this week" instead of Top 10, and streaming and coming soon keep date order.
- Signed-in people get the same page, as proposed in section 2.
- "Because you opened" appears only when its place is in the lower half of the screen or below, so nothing jumps. After a reload part-way down the page it shows on the next visit.
- The mood grid is six across from 1024 px, four from 768 px, and on phones stops after the large poster and four more.
- Added after this plan: an "Award winners" row under the moods, and an awards line with the full list on film pages (README, "Awards"). The mockup is [design-preview/Awards.html](../design-preview/Awards.html); its Best Picture wall was not built.
- Added after this plan: the film page darkens the picture itself behind its words, so they read on bright artwork (SPEC.md section 12).
- Still open: custom SMTP (needed before pushing sign-up), and whether production keeps each visitor's address for the chat limit.
- Not checked: signing in or up, a signed-in view of the new page, keyboard and screen-reader use, load speed, the live AI chat.
- The JioHotstar chip is thin: nothing new in the local copy, and 3 films on the live API.
- The sections below are the plan as written before building. "Today's problems" describes the old page.

The mockup is [design-preview/GuestHome.html](../design-preview/GuestHome.html) (preview server `mockup`, port 4555). It uses real film data from the public API, with posters loaded from TMDB.

**Goal:** a first-time visitor sees in a few seconds what the app is, what is popular, what is in theatres, new on streaming and coming, and can act without an account.

## 1. Today's problems, worst first

Seen on https://rolling-now.vercel.app at 1440x900 and 375x812.

1. **Phones:** at 375 px, Sign in is cut off and Sign up is off screen.
2. **No footer:** no TMDB or JustWatch attribution on the home page.
3. **No explanation:** nothing says what the app is or points to Ask. No `h1` when the featured film has a logo image.
4. **Navigation vanishes** once the mood chips stick, for the whole lower half.
5. **Country:** every visitor gets Canada, with no way to change it from the home page.
6. **Phone spacing:** 40 px side margins leave little more than one poster per row.
7. **Monotony:** after the first screen it is rows of same-size posters.

## 2. The new page, top to bottom

| # | Section | Shape | Data | A tap does |
|---|---|---|---|---|
| 1 | "What do you feel like watching?" with an input and chips, over a rotating backdrop | Full screen | `/api/home` picks | Ask: opens the chat with the text. Chips: open Search with the filter set. Surprise me: opens a highly rated film. Film name: opens it |
| 2 | Top 10 right now | Posters with huge outlined numbers | New: released, 100+ votes, by popularity; may repeat the featured films | Film page |
| 3 | Because you opened X (only after opening a film) | Poster row | Film id kept in the browser, then that film's similar films | Film page |
| 4 | Big releases | Bento: one big, one wide, one small, one "Surprise me" | Two upcoming films, one in theatres | Film page, or a surprise pick |
| 5 | In theatres now, with country chips | Poster row | `/api/new` nowPlaying | Chips change country; film page |
| 6 | New on streaming, with service chips | Wide 16:9 cards | `/api/new` landed | Chips change service; film page |
| 7 | Coming soon | Wide cards with a day countdown | `/api/new` upcoming | Film page |
| 8 | Pick a mood | Round moods, then a mosaic with one large poster | `/api/home` moods | Mood swaps the mosaic in place |
| 9 | One highly rated film and its tagline | Full-width picture | `/api/feed` top-rated | Film page |
| 10 | Popular in Hindi | Poster row | `/api/feed` popular-hi | Film page |
| 11 | "Keep what you find" | Rounded band | none | Sign up, Sign in |
| 12 | Footer | Plain text | none | Attribution |

This replaces the "Popular right now" strip, "Trending this week", the six mood rows and the sticky mood tabs.

**Proposal, your choice:** signed-in people get the same page, with their "For you" rows and "New on your services" after the first screen, and no join band. One page is less to build and keep.

## 3. How it behaves

| Moment | What happens |
|---|---|
| Arriving | No animation. Header is clear over the backdrop |
| Scrolling past 40 px, desktop | Header shrinks and gets a dark backing; Sign up becomes filled; Sign in stays |
| Scrolling down, phone | Logo and Sign in/up slide away; the bottom tab bar stays |
| Scrolling up, phone | The top bar returns |
| A section comes into view | It rises once (400 ms) |
| Backdrop | Changes about every 9 s; stops once someone picks a dot or starts typing; does not run while scrolled away |
| Opening a film | Existing dive; Back returns to the same spot; tab bar hides while the film is open |
| Visitor taps Save, seen or heart | Sign-in dialog straight away, no "Save to" menu first |
| Reduced motion | No rotation, rises or slides |

## 4. Design language

**Kept:** ground `#0c0c0f`, surface `#16161b`, white as the only accent, Outfit, artwork leads, existing easing and focus rings, nothing hover-only, TMDB score only, JustWatch credit wherever availability shows.

**New: a set of shapes.** Two neighbouring sections never use the same one.

| Shape | Size, desktop / phone | Radius | Used for |
|---|---|---|---|
| Poster 2:3 | 176 / 136 px wide | 14 | ordinary rows |
| Numbered poster | 170 / 128, numeral 190 / 130 px | 14 | Top 10 only |
| Wide 16:9 | 340 / 264 | 14 | streaming, coming soon |
| Bento tile | rows of 250 / 340 and 190 | 24 / 20 | big releases |
| Circle | 108 / 76 | full | moods |
| Full-width picture | 62% / 52% of screen height | none | one break per page |
| Pill | at least 44 px tall | full | buttons, chips |

**Type:** first-screen headline weight 200, 38 to 76 px. Section titles weight 200, 40 / 28 px. Card names 15 px, details 13 px muted.

**Space:** between sections 96 / 56 px; side margins 64 / 16 px.

**Motion:** controls 200 ms, card lift 250 ms, section rise and dialogs 400 ms. The slow backdrop cross-fade (1 s) is the one exception.

### Rules in SPEC §12 that have to change

| Rule today | Proposal |
|---|---|
| No bottom tab bar | Allow it on phones (under 768 px) |
| Pill hides while mood tabs are pinned | Drop: the pinned tabs go away |
| Discover is a featured film, thumbnails, mood tabs and rows | Replace with section 2 |
| One filled button per view | Selected tabs, selected chips and date tags do not count. The header Sign up returns to outline while the join band is on screen (the mockup shows both filled) |

[VISION.md](VISION.md) already sets the 768 px breakpoint, the phone tab bar and the motion budget. The difference: tabs are Discover, New, Ask, Library, Search, because Jukebox does not exist yet.

## 5. Step by step

Each phase can ship on its own. Read the guides in `web/node_modules/next/dist/docs/` before writing Next code. Every phase: `npm run typecheck` and `npm run lint` pass, and the page is checked at 375, 768 and 1440 px.

### Phase 1: phone layout and footer (web only, whole app)

- **Do:** on phones, a top bar (logo, Sign in, Sign up) and a bottom tab bar; 16 px side margins; a footer with attribution; keep Back to top and the Ask input above the tab bar.
- **Files:** `pill-nav.tsx`, `profile-menu.tsx`, `back-to-top.tsx`, `(main)/layout.tsx`, `ask-view.tsx`, `globals.css`, the `px-10` containers.
- **Done when:** at 375 px nothing is clipped or scrolls sideways, all five tabs work, nothing hides behind the bar, the footer is there.

### Phase 2: header on scroll (web only)

- **Do:** backing after 40 px; phone top bar slides away on scroll down; remove the "hide while mood tabs are pinned" rule.
- **Files:** `pill-nav.tsx`, `catalogue.tsx`.
- **Done when:** navigation is reachable at every scroll position.

### Phase 3: new sections from data we already serve (web only)

- **Do:** bento, theatres with country chips (`settings.setRegion` already exists), coming soon with countdown, mood circles and mosaic, full-width picture, Hindi row, join band. Compute the countdown in the browser so a cached page never shows an old number. Upcoming films that are also trending go first.
- **Files:** `(main)/page.tsx`, `timely.tsx`, `catalogue.tsx`, `reveal.tsx`, `globals.css`, a few new components.
- **Done when:** the order matches the mockup (except phases 4 and 5), every film opens and Back returns, country chips change the list. Until phase 4, "Trending this week" stays where Top 10 will go.

### Phase 4: API changes, then Top 10 and streaming (deploy the API first)

- **Do:**
  - `/api/home` gains `top`: released, at least 100 votes, by popularity, 10 films. Without the floor the current number one has 11 votes.
  - `/api/new` gains a popularity order for `landed` and `upcoming`. Today "landed" is newest first, which fills the row with unknown films. The New page keeps date order.
  - Visitors with no chosen services get three chips from a small list of ids per country: CA 8, 119, 337; IN 8, 119, 2336 (JioHotstar); US and GB 8, 9, 337. The service list's own order is no use here: free ad services come first in some countries.
- **Files:** `api/src/catalog/catalog.ts`, `api/src/app.ts`, `web/src/lib/{films,upcoming,types}.ts`, home components.
- **Done when:** an API test shows `top` leaves out unreleased and thinly voted films; the first streaming cards are recognisable; the bento picks the two most popular upcoming films by itself.

### Phase 5: the Ask first screen

- **Check first:** the chat allows 20 messages per visitor and 3000 in total per day by default. The web server passes the visitor's address on to the API, but it is not confirmed that production keeps it. If it does not, all visitors share one allowance.
- **Do:** new first screen; Ask accepts `/ask?q=`; chips are plain Search links (`mood=cozy`, `mood=tense`, `runtime=90`, `decade=1990`), so they cost no AI calls.
- **Files:** `hero.tsx`, `ask-view.tsx`, `(main)/ask/page.tsx`.
- **Done when:** typing on the home page ends in a chat answer; chips open filtered Search; the page has one `h1`.

### Phase 6: gentle personal touches

- **Do:** sign-in dialog on first Save tap; "Because you opened X", stored only in the browser.
- **Files:** `save-menu.tsx`, `lib/gate.ts`, `sign-in-prompt.tsx`, `film-provider.tsx`, one new component.
- **Needs first:** custom SMTP, otherwise confirmation emails reach only the project team.

### Later

- Counting visitors' taps in the ranking. It needs anonymous storage, and at this size the numbers would be too thin to mean much.
- Guessing the country from the visitor's location.

## 6. Rest of the app

| Screen | Change |
|---|---|
| All | Phone tab bar and margins (phase 1); the shapes above |
| New | Reuse the wide countdown cards and service chips |
| Ask | Reword the line asking visitors to love or save films, which they cannot do |
| Search | Arrives pre-filtered from the chips; no redesign |
| Film, person | No change; tab bar hidden on the film page |
| Library | Visitor screen already works; no change |

## 7. Where the mockup differs from the build

- Country chips do not change the list. Ask, search chips and Save open a note. Film taps open a small card, not the film page.
- "Because you opened" reuses a mood row.
- The two big upcoming films were picked by name.
- The Top 10 order is approximate: the public API does not show popularity, so the six featured films were put first.
- Streaming uses today's newest-first order.
- It shows a text logo and a "Search" tab on desktop; the build keeps the reel logo and the expanding search icon.
- Its backdrop changes every 7 s.

## 8. Not checked

Sending a chat message, sign-up and sign-in, widths between 768 and 1440 px, keyboard and screen-reader use, load speed, production chat limits.
