# Ask: design and execution plan (draft, 2026-12-03)

**Status, 2026-12-04:** phase A is built and phase B's tool is built, on branch `ask-repairs` (not committed or deployed). Social ([SOCIAL-DESIGN.md](SOCIAL-DESIGN.md)) has since been merged, so phase C is no longer waiting on it. Sections 1, 2 and 9 describe Ask **before** these repairs.

| | State |
|---|---|
| Fixes 1, 3, 7, 8, 9, 11, 14 | Done, with tests |
| Fix 10 | The claim was **wrong**: Anthropic counts `max_uses` per turn, follow-up requests included. Only the daily cap was needed, and it is in |
| Fix 9, the address question | Vercel overwrites the forwarded address, so visitors reach the api as the web app. Set `CHAT_PROXY_SECRET` on both so each is counted alone [from Vercel's docs; not tried on the deployment] |
| Fix 8 | Swearing now reaches the model |
| Fix 7, a limit | The backup reads filters ("under 2 hours") only if a second model is reachable (`CEREBRAS_API_KEY`). Without one it searches by feeling, or by popularity |
| Phase B | `npm run job -- eval-ask` and a per-turn log line are in. Baseline below |
| Fix 2 (shown films) | Done: the page sends the ids of each reply's cards, the api looks the titles up |
| Added after the first real run | Hindi script defaults to Hindi films (in code); rules for someone in distress and for Hinglish; a firmer off-topic rule; only catalogue names and countries reach the instructions; refused earlier messages are not passed on |
| Fixed after testing in the page (2026-12-05) | Suggested replies scroll into view; the empty picks panel no longer mentions filters; "the first one" means the cards on screen (their list now sits beside the newest message); a cited web answer is no longer split mid-sentence, loses its "I'll check" line and is no longer taken back when a film lookup follows; the crisis reply also shows when the api cannot be reached or answers with an error. |
| Skipped | The thinking-on variant |

## Baseline on the real model (2026-12-05, local catalogue, Claude Haiku 5.5)

| Run | Conversations | Passed | Average turn | First words | First cards |
|---|---|---|---|---|---|
| Before the follow-up fixes | 61 | 60 | 2.6 s | 1.0 s | 2.9 s |
| After the shown-films fix | 64 | 61 | 2.5 s | 1.0 s | 2.9 s |
| After the last two tweaks, off-topic cases three times each plus four others | 40 | 40 | | | |
| Before the testing in the page, whole set | 65 | 64 | 2.7 s | 1.1 s | 3.0 s |
| After the testing in the page, whole set | 65 | 63 | 3.1 s | 1.5 s | 3.5 s |
| The reaction cases after one more rule (the Inception one six times) | 8 | 8 | | | |

About 15,000 tokens in and 430 out per turn, roughly $0.002 at list price. A pass means the automated checks held, not that the reply was good: "tell me about the second one" passed the first run while failing in substance. One run is one sample: "who won the 2010 World Cup" was declined in the first run and answered in the second, before the rule was made firmer. The one miss before the page testing was a family comedy night that included Finding Nemo, which is not tagged Comedy. The two misses after it: a reply that ended with the bare tool name "suggest_replies" (now cut in code), and "I loved Inception, more like that" searching without recording the film (also 1 in 3 on a repeat; a rule was added and it recorded 6 in 6). Eight plain "something like X" requests then recorded nothing. The whole set has not been run since those two changes.

Known limits: scope is the model's judgement plus a narrow filter, not a guarantee; earlier assistant replies come back from the browser and cannot be verified without storing threads. A conversation that sounds like distress is not written to `chat_log` (word list plus any reply giving a crisis line, so it can miss unusual phrasing); the message still goes to Claude to be answered.

How sure each claim is:

- **[measured]** counted or run on this machine, on the local catalogue copy (11,061 films, synced 2026-10-22). The live database may differ.
- **[code]** read in the source.
- **[estimate]** worked out, not measured.
- **[unverified]** needs checking.

The live site and the chat itself were not run, and no paid model calls were made.

## 0. The short version

Ask already works the right way round: the model understands the sentence, the catalogue and plain code pick the films. The best path is **not more AI**. In order:

1. **Repair** what is broken (one bug can save the wrong film to someone's account).
2. **Measure** the real Ask path, which today is not tested.
3. **Let it see more films**, above all Hindi ones.
4. **Remember what happened after a pick.** That is how it learns.
5. **Give it two shapes:** one confident answer for someone who knows nothing, depth for a fanatic.
6. **Bring friends in**, behind the social privacy rule.

## 1. How Ask works today [code]

```mermaid
flowchart TD
  U[Message] --> G{Off-topic filter}
  G -- off topic --> R[Fixed reply, no cost]
  G --> L[Daily limit]
  L --> A[Claude Haiku 5.5, up to 5 rounds]
  A -- search_movies --> F[SQL hard filters<br/>200 nearest by feeling or taste, or most popular]
  F --> K[Ranker: feeling, mood tags, taste,<br/>quality, novelty, stated preferences]
  K --> D[Diversity: max 4 per genre, 2 per franchise<br/>8 results]
  D --> A
  A -- show_movies --> C[3 to 5 cards, each with a why]
  A -- movie_details / web_search --> A
  A -- record_feedback --> S[Saved to account, taste recomputed]
```

| Piece | Where | Notes |
|---|---|---|
| Page | `web/src/components/ask-view.tsx` | Chat left, picks right. Takes `/ask?q=` from Discover |
| Stream | `web/src/app/api/ask/route.ts` → `POST /api/chat/stream` | Signed in: taste and library come from the database |
| Agent | `api/src/chat/agent.ts` | Tools: search, details, show, record feedback, suggest replies, web search |
| Pipeline | `retrieval.ts`, `ranker.ts`, `service.ts` | Also serves the one-shot `/api/chat` fallback |
| Taste | `personalize/taste.ts` | Love +1, Worth it +0.6, saved +0.3, Not for me -0.8, shrunk towards neutral, 365-day half-life |
| Stated preferences | `app_user.preferences` | Filters and boosts; the request always wins |
| Film data | `movie_tag`, `movie_embedding` | Mood tags from Haiku; 1536-number vectors |

**Keep:** catalogue-only picks, pure ranker, feedback inside chat, stated preferences, session mood never stored in the profile.

## 2. What is wrong today

Fix these before adding anything.

| # | Problem | Evidence | What the person sees | Fix |
|---|---|---|---|---|
| 1 | **Title matching is too loose** (trigram match, floor 0.3) | [measured] "Parasite" → *Parampara* (1993), "Spirited Away" → *Spirited*, "Breaking Bad" → *Breaking Away*, "Squid Game" → *Game* | "I loved Parasite" can **save Parampara as loved** [code]. "Something like Parasite" searches from the wrong film | Match this chat's shown films first. Otherwise require the same normalised title, or ask "Did you mean *Spirited* (2022)?". Never write to an account on a fuzzy match. A threshold alone is not enough (Spirited scores 0.64) |
| 2 | **Shown films are forgotten** between turns: only text is sent back, and the prompt tells the model not to list films | [code] | "Tell me about the second one" has nothing to resolve | Browser sends the shown film ids per reply and the last criteria; the server looks the titles up itself and adds one "Shown: 1. Title (year)" line |
| 3 | **Seen list cut to 600** reactions, unordered, when signed in | [code] `person.ts` | Someone with a big history gets seen films again | Build the seen set from all rows; cap only the taste signals, newest first |
| 4 | **Most Hindi films never appear**: 50-vote floor, 300 for "Surprise me" | [measured] 632 of 2,638 can be offered; 55 for surprise | A thin, repetitive Hindi shelf | Per-language floor (Hindi 10 → 1,780). The vote-weighted rating already guards quality |
| 5 | **Family filter ignores Indian certificates** | [measured] only 44 Hindi films pass "PG" at 50+ votes; 1,539 Hindi films have an Indian certificate | Hindi family night is nearly empty | Map U → G, U/A 7+ → PG, UA and U/A 13+ → PG-13, U/A 16+ and A → R. With fix 4, the 324 U-rated Hindi films with 10+ votes could pass |
| 6 | **Learned people and the taste vector never score** in chat; no "close to something you disliked" penalty (SPEC 5.3) | [code] `featuresOf` passes no people or embedding | Loving five films by one director barely matters | Reuse `TasteStore.features` and `cosines`; add the penalty |
| 7 | **No fallback when Claude fails**: out of credit shows an error, because 503 is sent only when the key is missing | [code] | Ask looks broken | Fail before the stream starts → 503; mid-stream → run the one-shot path |
| 8 | **Off-topic filter refuses real requests** | [measured] refused: "that last one was shit, show me better", "movie about the porn industry like Boogie Nights", "films that act as comfort food" | A normal film fan gets told off | Block only explicit asks and rule overrides; leave swearing and film subjects to the model |
| 9 | **Daily limits live in memory**, but the API runs on Vercel | [code]; whether production keeps visitor addresses is [unverified] | The spend cap is not reliable; visitors may share one allowance | First check which address the deployed API sees: if Vercel replaces the forwarded one, every visitor shares 20 a day, and a durable counter would only enforce that harder. Key signed-in people by user id, then move the counter to a Postgres table |
| 10 | ~~Web search is capped per model call, not per turn~~ **No daily cap on paid searches** | The per-call reading was wrong: [Anthropic's docs] `max_uses` covers the whole turn | At most 2 a turn, but nothing limited a day | A daily cap |
| 11 | **`chat_log` is never purged**, and reset or delete leaves the message text | [code]; SPEC promises 30 days | A broken privacy promise | Delete old rows in the nightly job; delete on reset and account delete |
| 12 | **The eval tests a different path**: `eval-chat` runs the one-shot pipeline, not the agent | [code] | Ask can get worse unnoticed | Phase B |
| 13 | **Cards appear only after the second model round** | [code] | A wait on skeletons | Send cards with factual reasons right after the search; replace the why when it arrives |
| 14 | **An empty model answer or refusal can leave a blank reply** | [code] | Silence | A fixed line plus popular picks |
| 15 | **The chat is lost when you switch tabs** | [code] component state only | Start again | Keep the turns in `sessionStorage` |

## 3. What the data can and cannot answer [measured]

| Request | Support | Verdict |
|---|---|---|
| Genre, length, year, language, actor, director | Direct filters | Solid |
| "Tense", "funny", "dark" | 5,284 / 3,639 / 3,041 films | Solid |
| "Cozy", "relaxing" (the first starter chip says cozy) | 191 films; **2 Hindi** can be offered | Weak |
| "Happy ending" | Ending known for **1%** | Does not work |
| Pacing | 51%, and Ask cannot ask for it | Unused |
| Energy, intensity, suspense | 97% | Good |
| Hindi anything | Mean tag confidence 0.49 (English 0.67); 2,335 films overall have a thin overview | Down-weighted |

Fixes, cheapest first:

1. **No model cost:** "cozy" means relaxing *or* heartwarming *or* uplifting, with energy at most 2. This needs a ranker change too: today a film with one of three requested moods scores a third, so these need any-of scoring. The pool grows to **1,818 English and 178 Hindi** films at 50+ votes (424 Hindi at 10+) [measured].
2. **Honesty, free:** when someone asks for a happy ending, say we cannot confirm endings. Never imply it.
3. **One re-tagging pass** for ending and cozy using the model's own knowledge of well-known films, labelled `llm_knowledge` with capped confidence. About $1 to $2 by Batch API [estimate]. Ship only if a hand check of 50 is at least 80% right; the model can invent endings.

## 4. Target design

### 4.1 One funnel

```mermaid
flowchart LR
  I[Understand<br/>model or button] --> C[Gather candidates<br/>several sources]
  C --> R[Rank<br/>plain code]
  R --> P[Present<br/>1 pick + 2 alternates]
  P --> O[Outcome<br/>opened, saved, watched, why not]
  O --> T[Taste and repeat rules]
  T --> C
```

### 4.2 Several candidate sources, one ranker

Today one list of 200 is ranked: nearest to a feeling or a taste average, or the most popular. A taste **average** blurs someone who loves both horror and romcoms into neither. Gather a union instead, each source carrying its own reason:

| Source | Reason shown | Needs |
|---|---|---|
| Nearest to the feeling (exists) | "fits tired and gentle" | |
| Matching mood tags | "mood: relaxing" | |
| Neighbours of each recent loved film | "close to *Barfi!*" | |
| Films by people they love | "from a director you keep loving" | |
| Quality films with few votes | "less known" | |
| Friends loved it | "Asha: Unforgettable" | Social step 2 |
| New from people they follow | "new from someone you follow" | Social step 5 |

Add ranker terms one at a time, each kept only if the eval does not drop: loved people, nearness to any loved film, disliked-neighbour penalty, recently-shown penalty, friend signal.

### 4.3 Use the model only where it helps

| Turn | Handled by |
|---|---|
| Fixed buttons: Shorter, Lighter, Newer, Different ones, Surprise me, mood taps | Code edits the criteria and re-ranks. Template reason. **No model call** |
| A sentence, a feeling, a comparison | Agent |
| A question about a film | Agent with film facts |
| Recent news or trivia | Agent with web search, capped |
| Off topic | Filter |

This also means Ask still does something useful when the daily limit or the credit runs out.

### 4.4 The shape of an answer

This is VISION's "Tonight" home: **one build with two ways in** (a screen of taps, or the chat).

**One pick, two alternates**, with the slots chosen by code; the model only writes the why, so early cards never reorder: *Best* (highest score), *Safe* (very well rated, close to taste), *Stretch* (outside the usual, labelled so). Each shows one reason, runtime, where to stream on your services, and "ends about 11:40" worked out in the browser. "More" reveals the rest.

## 5. Two very different people

| | Knows nothing about films | Movie fanatic |
|---|---|---|
| Problem | Cannot name a mood or a genre | Has seen the obvious answers |
| Start | Three taps: how long, who is with you, light or intense | A sentence with specifics, or an imported history |
| Cold start | "This or that" with 8 posters, kept in the browser | Import Letterboxd, IMDb or Trakt export |
| Answer | One pick, plain words, no jargon | A shortlist with why, comparisons, deeper cuts |
| Follow-ups | "Seen it", "Not this", "Something else" | "Slower", "pre-1990", "no remakes", "convince me" |
| Trust | "Safe choice", where to press play | Honest uncertainty; will disagree with you |
| Learning | One question after watching | Ratings, rewatches, "what do you think I like?" |

Newcomer: *"idk, something good"* → "How long have you got?" (taps) → one pick, two alternates → next visit: "Did you watch *Piku*? Loved it / Fine / Not for me / Not yet."

Fanatic: *"Neo-noir I haven't seen, under two hours, nothing by Nolan"* → excludes the imported history → three picks with one lesser-known → *"why the second over the first?"* → a comparison from film facts.

"Nothing by Nolan" uses the `people_exclude` criteria field (built). It knows only directors and the top 10 cast, so cameos slip through, and it lasts only while the request is still in the chat history.

### Situations to handle

| Situation | Ask should |
|---|---|
| Nothing matches | Name the limit that caused it; one button to relax it |
| Film not in the catalogue | Say so, then offer near ones. Never swap silently |
| Two films share a title | Ask, with years |
| Already seen the pick | One tap: seen, replaced in place |
| Hinglish ("kuch halka dikhao") | Understand it; add golden cases [unverified] |
| Couple who disagree | Blend: favour the film neither dislikes over one that only one adores; allow a veto each |
| Parents or kids in the room | A saved "company" preset: rating cap, avoided genres |
| Watching for someone else | A switch: "don't learn from this" |
| "I have until 11" | Turn into a maximum runtime |
| Asks about an ending | Warn first; spoil only on a second yes |
| Someone sounds in real distress | A gentle fixed line that suggests talking to someone, then optional light picks. Today's prompt has no rule for this. Write no `chat_log` row for that turn (today every turn is logged) |
| Limit reached or model down | Buttons and search keep working |
| Instructions hidden in a web page, overview or a friend's text | Treat as data; picks still only from tool results |
| Streaming listing wrong | "Wrong? Tell us" (VISION: honest availability) |

## 6. How it learns over time

### 6.1 Layers

| Layer | Example | Stored | Lasts |
|---|---|---|---|
| Right now | "tired tonight" | Browser only | The session. **Never** the profile |
| Told outright | "no horror" | `preferences` | Until edited |
| Learned taste | leans to slow dramas | `user_taste` | Fades over a year |
| Outcomes (new) | shown, opened, watched | `ask_pick` | 180 days |
| Friends (after social) | what they loved | Social tables | While visible to you |

### 6.2 The missing memory: what happened to a pick

`interaction` rows are written but never used for learning; "Not right now" is forgotten; nothing links a pick to a viewing [code].

```sql
create table ask_pick (
  id bigserial primary key,
  user_id uuid not null references app_user on delete cascade,
  conversation uuid not null,
  movie_id int not null references movie on delete cascade,
  slot text not null,          -- best | safe | stretch | more
  terms jsonb not null,        -- the ranker's numbers, no message text
  shown_at timestamptz not null default now(),
  opened_at timestamptz,
  dismissed_at timestamptz,
  dismissed_why text,          -- seen | too_long | not_tonight | not_for_me
  asked_at timestamptz         -- "did you watch it?"
);
alter table ask_pick enable row level security;
```

No message text and no mood is kept. Visitors keep the same thing in the browser. Delete with account and taste reset; include in export.

### 6.3 Signals

| Signal | Today | Proposed effect |
|---|---|---|
| Loved, Worth it, saved, Not for me | Used | Keep |
| Watched after a pick, then a verdict | Not linked | The strongest signal; ask once |
| Shown and ignored | Lost | Do not repeat for two weeks (fading). **No** taste change |
| Opened | Lost | Success measure only |
| "Seen it" | Used if said in chat | Exclude, with an unknown date |
| "Too long", "not tonight" | Lost | This session only |
| "Not for me" | Used | Taste, as now |
| Rewatch / dropped | Not possible yet | Strong plus / weak minus (social steps 2 and 3) |
| Age of a signal | From `updated_at`, so any edit makes it look new | Use the date of the rating or verdict event itself |

### 6.4 Getting smarter in three stages

1. **Hand-set weights, checked by the eval.** Enough for you and friends.
2. **Shortlist behaviour:** if someone always takes the stretch pick, offer more of them. One stored number per person.
3. **Fit the weights** from outcomes (a small logistic regression in TypeScript, no new library) once there are about 500 resolved picks. With a small group this may never happen, and that is fine.

### 6.5 Honesty rules

- "What do you think I like?" answers in chat from the same data as the Taste page, with "that's wrong" muting it.
- No guessing about health, mood or other sensitive traits (SPEC 9).
- Learning from time of day or weekday would be a **new rule**. Off unless you decide otherwise.

## 7. Ideas, ranked

Effort: S about a day or two, M about a week, L more [estimate].

| Idea | Who | Effort | Needs | Call |
|---|---|---|---|---|
| One pick + two alternates | Both | S | | Build |
| "Did you watch it?" | Both | S | `ask_pick` | Build |
| Three-tap start | Newcomer | S | | Build |
| This-or-that taste quiz | Newcomer | S | | Build |
| "Don't learn from this" | Both | S | | Build |
| "Ends about 11:40" | Both | S | | Build |
| Import watch history | Fanatic | M | Fix 3, strict matching; check real export files [unverified] | Build |
| Friends tool: "what did Asha love?" | Both | S | Social step 2 | Build |
| Watch together (blend two or more) | Both | M | Social steps 1, 2 | Build |
| Double feature | Fanatic | S | | Next |
| "What Villeneuve have I missed?" | Fanatic | M | Filmography tool | Next |
| "Convince me" / argue back | Fanatic | S | Prompt and eval cases | Next |
| Starter path: "get me into noir in five films" | Both | M | | Next |
| "That film where…" scene search | Both | M | Vector search first, web second | Next |
| Voice input | Newcomer | S | Browser support varies [unverified] | Next |
| Awards: "Best Picture winners I haven't seen" | Fanatic | M | Awards data ([mockup](../design-preview/Awards.html)) | Parked |
| Franchise watch order | Fanatic | M | Social step 5 | Parked |
| Content advisory (violence, intimacy, scares) | Parents | L | New tagging | Parked |
| Search by soundtrack feel | Fanatic | L | VISION jukebox | Parked |
| Weekend email with three picks | Both | M | SMTP | Parked |

## 8. Friends: what the social build must get right for Ask

| Social step | Ask gains | Get right while building |
|---|---|---|
| 0 SMTP, real deletion | Friends can join | Deletion clears chat data too |
| 1 Handles, follow, block | "Who" in a question | Handles limited to letters, digits, underscore: they will reach a prompt |
| 2 Private titles, diary | Friend signals and reasons | **Today "seen it" said in chat stamps `now()`**; after the diary it would show friends a viewing dated today. Allow "watched, date unknown" |
| 3 Watching status | "Did you finish it?" feeds outcomes | One prompt, shared with `ask_pick` |
| 4 Series | Series answers | Ask stays films-only until series are tagged and embedded; card ids carry the media type |
| 5 Follow things | "Anything new from people I follow?" | New writer, producer and composer credits must not count in Ask's people filter or `resolvePeople`, or "films with X" returns ones they only produced (SOCIAL-DESIGN 11) |
| 6 Taste match | Watch together | The stored vector includes private titles; blend from visible ones |

Rules for Ask:

- Every friend read goes through `can_view` **and** `share_activity`, skipping private titles.
- A reason may name a friend only if that viewer may see that item.
- Never put bios, list names or other free text from another person into a prompt.
- Friends' handles and verdicts would go to Anthropic: say so on the privacy page.

## 9. Speed and cost

Prices from [Anthropic's pricing page](https://platform.claude.com/docs/en/about-claude/pricing), read 2026-12-03: Haiku 5.5 $0.10 per million input tokens, $0.50 output, $0.01 cache read; Sonnet 5.5 $2 and $10; web search $10 per 1,000.

| | Estimate [estimate] |
|---|---|
| Fixed prompt and tools | about 12,000 characters [measured], roughly 3,500 to 4,000 tokens |
| One turn, two rounds | about 11,000 in, 550 out: **$0.0014** |
| One web search | $0.01, about **7 whole turns**, before its result tokens |
| 3,000 turns in a day (the cap) | about $4; with one search each, about $34 |

So, in order:

1. **Enforce limits and cap searches** (fixes 9, 10; done). This is where the money can run away.
2. **Prompt caching:** put the fixed instructions in their own system block with `cache_control`, the person's profile after it. Perhaps 40 to 50% cheaper per turn [estimate]; confirm with `usage.cache_read_input_tokens`.
3. **Fixed buttons skip the model.**
4. **Stay on Haiku 5.5.** Try Sonnet only if the eval shows a gap. Changing the model name alone would fail: the code sends `thinking: disabled`, which Sonnet 5.5 rejects.

Speed targets, to be measured first: first words under 1.5 s, first cards under 3 s. (The one-shot path measured 4.7 s in October; the agent has no figure.)

Database: 248 MB locally of the free 500 MB. `ask_pick` is tiny at this scale.

## 10. Knowing it is good

- **Agent eval:** run `ChatAgent` with a recording sink. The 30 golden questions plus: refinements, "the second one", "I loved Parasite", Hindi and Hinglish, vague newcomer asks, distress, injection, the refused sentences from fix 8.
- **Model-free tests:** title matching, ranker terms, certificate mapping, limit counter.
- **Persona replay** (SPEC 10.4): newcomer, fanatic, Hindi family, couple.
- **Live measures** from `ask_pick`: picks opened or saved; picks watched; turns until a pick is taken; repeats; share on the person's services; cost and time per turn.

A 40-question run costs a few cents at the estimate above.

## 11. Build order

Each phase ships on its own. Every phase: type checks, tests and the eval do not get worse.

| Phase | When | Builds | Done when |
|---|---|---|---|
| **A. Repair** | Done 2026-12-04 | Fixes 1, 3, 7, 8, 9, 10, 11, 14 | Unit tests: "I loved Parasite" saves nothing wrong; a 1,000-film history is fully excluded; limits hold across instances |
| **B. Measure** | Tool done; baseline run pending | Agent eval; log tokens, rounds, searches, time per turn. Optional variant: thinking on at low effort instead of disabled, which may remove the leaked-tool-call workaround [unverified] | A baseline table exists |
| **C. See more** | Next | Fixes 2, 4, 5, 6, 13, 15; cozy mapping; honest endings; prompt caching | "The second one" works; Hindi reach about 1,780; first cards sooner than baseline |
| *Social steps 0 to 3* | | See SOCIAL-DESIGN | |
| **D. Learn** | After social step 3 | `ask_pick`, "did you watch it?", why-not taps, first-event ages, "don't learn from this" | A shown, ignored film does not return for two weeks; a watched pick changes the next answer |
| **E. Two doors** ("Tonight") | After D | One + two, three taps, this-or-that, model-free buttons | A newcomer reaches a pick in three taps with no typing |
| **F. Fanatic** | After A and D | Import, filmography, double feature, argue back | An imported history is never re-offered |
| **G. Together** | After social steps 2 and 6 | Friends tool, friend reasons, blending | A private title or blocked person never appears, covered by tests |
| **H. Later** | | Ending re-tag, series, follows, awards, jukebox | |

If only one week is available: **A and B.** Phase A is checked by unit tests; the agent baseline arrives with B.

## 12. Decisions for you

1. ~~Do phases A and B before social?~~ Settled: social is merged and A is built. Phase C can start.
2. Accept the Indian certificate mapping in fix 5?
3. Keep web search, capped at about 100 a day? (Recommended.)
4. Hindi vote floor of 10?
5. Learn from time of day? (Recommended: no.)

## 13. Not checked

The live site; the agent against a real model (still true on 2026-12-04); the live database (these counts are from the local copy); token counts; how Hinglish behaves; export formats of other services; the visitor-address setup on the deployment.
