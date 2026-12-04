# Redesign: screens, behaviour and backend

Design canvas (phone, desktop and design language pages): https://claude.ai/artifact/QCRPZS5XQG3NJVwhUp2RCn

Build steps 1 to 3 are written but not yet committed or deployed. It sits on top of the social design in [SOCIAL-DESIGN.md](SOCIAL-DESIGN.md) and covers build steps 1 to 3 (films only). Series, following actors and studios, and notifications are not drawn. Neither are signed-out Friends (it is the empty screen with a sign-in invitation) or editing your bio ("Edit profile" only opens the handle screen on the canvas).

The canvas uses sample people and public-domain film images. Text in square brackets (`[Service name]`, `[score]`, `[n]`) stands for real data.

## 1. The look

The current app's language, tightened.

| | |
|---|---|
| Colour | Ground `#0c0c0f`, surface `#16161b`, raised `#1f1f26`, ink `#f3f2ef`, muted `#a3a29e`. White is the only accent. New: amber `#ffb457` only for "watching now", soft red `#ff9d94` only for block and delete |
| Type | Outfit, sentence case. Page title 40/48 phone, 56/64 desktop. Section 22/28, 28/34. Body 15, 17. Meta 12 to 13, 13 to 14. Button 15 |
| Shapes | Poster 2:3 radius 14. Wide 16:9 radius 14. Tonight's pick radius 24. Cards 20. Sheets and dialogs 28. Anything pressable is fully round, except the four film action tiles (radius 20) |
| Buttons | Primary white, 52 or 48 high. Secondary translucent, 44. Outline for an on state. Quiet for the way out. Nothing smaller than 44 |
| Depth | Ground, surface (faint inner edge, no shadow), floating (tab bar, sheet, dialog) |
| Spacing | Steps of 4. Margins 16 phone, 64 desktop, content up to 1280. Sections 32 apart on phone, 40 on desktop |
| Motion | 200 ms press, 250 ms toggle, 400 ms sheet, ease out. Off with reduced motion |

## 2. Navigation

- **Phone:** floating bar with Discover, New, Ask, Library, Search.
- **Desktop:** pill at the top with Discover, New, Ask, Library; search and your avatar on the right.
- **Friends is not a tab.** The avatar opens your profile, which holds Friends, follow requests and privacy. Discover still shows who is watching now.
- The badge on the avatar counts waiting follow requests only.
- Signed out, Friends invites you to sign in. The first signed-in visit to Friends asks for a handle.
- The New page keeps its tab and is not redrawn here.

**Filters:** none on Discover or Friends. Search has one sideways-scrolling row, with the full set in a sheet (phone) or a panel (desktop).

**Scrolling:** the header gains a dark backing, the tab bar stays, and on Search the filter row sticks under the header. Returning to a tab keeps your place; tapping the active tab goes to the top. (The canvas draws pages at rest; these are not animated there.)

**Saving:** toggles change at once and roll back with a message if the save fails. A section with nothing in it is left out.

## 3. Screens

Each has a `Desktop…` twin on the canvas. "Exists" means the API route is there today.

| Screen | Shows, and when | Tap | API | Step |
|---|---|---|---|---|
| Friends (`Main`), from your profile | Requests card if any are waiting; Watching now if a friend is; Lately by day | Row: film. Avatar: person. Plus: find friends | New: `friends/now`, `friends/activity`, `follow-requests` | 2, 3 |
| Friends, empty | Until you follow someone | Find friends, share handle | None | 1 |
| Find friends | Your handle, search results | Follow becomes Requested or Following | New: `users/search`, `users/{handle}/follow` | 1 |
| Requests and followers | Two tabs on phone, two columns on desktop | Accept, decline, remove | New: accept, decline, remove follower, **follower list*** | 1 |
| Discover | One pick with its reason; Watching now if live; finish question if expired; Made for you; New on your services; In theatres | Not tonight swaps the pick | Exists: `me/feed`, `new`. New: `friends/now` | 3 for the social parts |
| Search | Field, filter row, count, grid of 3 (phone) or 6 | Poster: film | Exists: `movies/search` (mood, length, decade, services, sort). New: **language filter, total count*** | independent |
| Film | Watchlist and trailer; Watching, Seen, Rate, Share; where to watch; friends' ratings; keep private; story; cast; similar | Watching turns amber and starts the timer | Changes: `PUT me/titles` takes `status`, `private`, `watchedAt`. New: **friends on a title*** | 2, 3 |
| Did you finish? | Once, after a watching mark expires | Finished then rate; Still watching; Not tonight | `PUT me/titles` (`watched`, `status`) | 3 |
| Library, lists | Tabs, list cards, New list (header button and last tile) | Card: list | Exists: `me/library` | 2 |
| One list | Who can see it, share, copy link, films, Add films | More: rename or delete | Changes: `PATCH me/lists/{id}` takes `visibility` | 2 |
| New list | Name, who can see it (starts Private) | Create is off until named | Changes: `POST me/lists` takes `visibility` | 2 |
| Your profile | Identity, Friends, follow requests, counts, lists, diary with locks on private entries | Edit, share, privacy | New: `users/{handle}`; `PATCH me` takes handle and bio | 1, 2 |
| A friend's profile | Follow state, watching now, lists, diary; taste match | More: block or report | `users/{handle}` | 1, 2; taste match 6 |
| Before approval | Handle, name, bio, Follow | Follow becomes Requested | `users/{handle}` | 1 |
| Not found | Blocked and mistyped look identical | Find friends | Same 404 | 1 |
| Pick a handle | First visit; availability as you type | Continue is off until free | `PATCH me` | 1 |
| Privacy | Approve followers, share activity, watching now (off); requests, followers, blocked | Switches save directly | `PATCH me`. New: **blocked list*** | 1 |
| Block or report | Confirm before blocking; report asks a reason | | New: `block`, `reports` | 1 |

Taste match is step 6: leave that card out until then.

### * Gaps the screens expose

These are needed by the design and are not in SOCIAL-DESIGN section 7:

| Need | Suggested |
|---|---|
| Friends' ratings on a film | `GET /api/me/friends/titles/{type}/{id}`, through `can_view` and both private flags |
| List visibility | `visibility` on the existing `POST` and `PATCH /api/me/lists` |
| Follower and following lists | `GET /api/me/followers`, `GET /api/me/following` |
| Blocked accounts | `GET /api/me/blocks` |
| Follower and following counts | Fields on `GET /api/users/{handle}` |
| Language filter and result count on Search | `language` and a total on `GET /api/movies/search` (today it returns only the page of films) |
| Cancel a request or unfollow | Already covered by `DELETE /api/users/{handle}/follow` |

## 4. Building front and back together

Build one slice at a time: migration, API with tests, web server action or route, then the screen. Follow SOCIAL-DESIGN section 12.

| Slice | Database | API | Web |
|---|---|---|---|
| A. Look (no backend) | none | none | Tokens in `globals.css` (add amber and red), `pill-nav` styling, `search-view` filter row and sheet, `film-view` action rows with where to watch moved up |
| 0. Accounts | none | real account deletion | export and delete buttons |
| 1. People | profile columns, `user_follow`, `user_block`, `report` | profile, search, follow, requests, followers, block, report | `/profile` gains Friends and requests; `/friends`, `/friends/find`, `/friends/requests`, `/u/[handle]`, handle prompt, privacy in `settings-view` |
| 2. Sharing | list `visibility`, `private`, `watch_entry` | activity feed, friends on a title, list visibility | activity list, diary, `lists-view`, keep-private switch |
| 3. Live | `status`, `status_at`, `status_expires_at` | `friends/now` | amber states, Discover strip, finish sheet, refresh on focus and about once a minute |

Slice A can ship first and alone. The other new title fields also touch the sync code listed in SOCIAL-DESIGN section 11.

Components to reuse: `confirm-dialog` (block, delete), `save-menu`, `your-take` (rating), `why-this`, `toaster`, `sign-in-prompt`, `cast-sheet` (sheet behaviour).

## 5. Still to decide

1. **"Turn it off":** drawn as SOCIAL-DESIGN reads it: separate switches for approval and activity, plus watching now.
2. **Handle rules:** the design assumes 3 to 20 letters, numbers or underscores. SOCIAL-DESIGN does not say.
3. **Public lists:** drawn as "anyone signed in", with share links working whatever the setting.
