# M2 plan: enrichment (mood tags and embeddings)

> Written while the api was Java (Spring Boot). The api has since been rewritten in TypeScript with the same behaviour; read class names here as the matching files in `api/src`, and see SPEC.md section 14.

Goal (SPEC section 4 and 11): every film in the catalogue gets controlled-vocabulary mood and thematic tags and an embedding, so the read API can filter by mood, find similar films by feel, and answer vibe queries. Done when tag accuracy is at least 80% on a hand-check and vector search returns sensible neighbours.

## Design

- **Vocabulary** (SPEC 4.1) lives in one Java class and is enforced in code, not only in the prompt: whatever a model returns is normalised (unknown values dropped, numbers clamped, lists capped) before it is stored. A model can only ever produce a wrong tag, never a value outside the vocabulary.
- **Input to the model** is title, year, language, genres, keywords, tagline, overview and nothing else. TMDB text is untrusted, and the output is constrained, so prompt injection can at worst cause a wrong tag.
- **Providers** behind one `Tagger` interface: Anthropic (`claude-haiku-5-5`, structured output via the official Java SDK) and Cerebras (`gpt-oss-120b`, OpenAI-compatible chat completions with a JSON schema). Both are measured in the pilot; one is chosen for the full run. `movie_tag.model` and `prompt_version` record who tagged what, so reruns can be targeted.
- **Embeddings**: OpenAI `text-embedding-3-small` (1536 dims) over `title (year). genres. keywords. tagline. overview. summary. moods.`, stored with an `input_hash` so only changed inputs are re-embedded.
- **Jobs** (CLI, like ingest): `tag-movies`, `embed-movies`, `pilot-tags` (dry run: both providers on the same sample, written to a JSON file, nothing stored).
- **Read API after M2**: the UI moods come from tags when a film is tagged (genre fallback otherwise); `similar` uses vector neighbours when available; film detail returns the one-sentence vibe `summary`; a new `GET /api/movies/vibe?q=` embeds the query and returns nearest films.

## Pilot and gates

1. Pilot on 100 films, stratified (50 English, 50 Hindi, including thin overviews), identical for both providers.
2. Measure: out-of-vocabulary rate, null rate on thin overviews, agreement between the two models per field, tokens per film and projected cost for the full catalogue.
3. Hand-check 30 films (read the overview, judge each tag set right / partly / wrong). Gate: at least 80% right-or-partly with no systematic failure. If Haiku fails, move up to Sonnet 5.5 as SPEC 4.2 says.
4. Cost gate: the full run proceeds automatically if the projected spend is under about 30 USD; otherwise stop and report.
5. Full run, then embeddings, then retest the read API and run vibe queries by hand.

## Tests

Vocabulary normalisation (pure unit tests), provider request and response handling against mocked HTTP, tag and embedding persistence and nearest-neighbour SQL on Testcontainers, read API with tags (mood filter, similar, vibe endpoint with a stub embedding client).

## Outcome (2026-10-22)

- Pilot (100 films, 50 Hindi, 35 thin overviews): both providers returned valid output for all 100. Claude Haiku 5.5 averaged 3.1 moods on English and 2.2 to 2.5 on Hindi, set confidence about 0.43 on thin Hindi overviews, and left energy empty for 10 of 25 thin Hindi films. gpt-oss-120b used 3.4 to 3.7 moods everywhere and was more confident on thin data. Mood agreement between the two: at least one shared mood on 100% of films, Jaccard 0.63. Haiku was chosen. Cost per film about 1,550 input and 140 output tokens.
- Hand check (30 films): about 25 right, 5 partly right, 0 wrong for Haiku. Known weaknesses: "tense" and "dark" are over-assigned to thrillers; `ending` is almost always "unknown" because overviews rarely say how a film ends; `pacing` is often empty.
- Full run: 7,752 films tagged before Anthropic credit ran out; 3,304 remain. Re-run `tag-movies` after topping up.
- Embeddings: the first version included the title in the embedded text, and short queries then matched titles ("creepy" returned "Creep", "Creepshow"). Removing the title fixed it. pgvector HNSW scans also stopped early under filters, returning too few rows; `hnsw.iterative_scan = strict_order` fixed that.
