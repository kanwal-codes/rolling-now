import { createHash } from "node:crypto";
import { vectorLiteral, type Sql } from "../db.ts";
import type { TagInput, TagResult } from "./tagger.ts";
import { PROMPT_VERSION } from "./vocabulary.ts";

const INPUT_COLS = "m.id, m.title, extract(year from m.release_date)::int as year, m.original_language, m.genres, m.keywords, m.tagline, m.overview";

const input = (r: any): TagInput => ({ id: r.id, title: r.title, year: r.year ?? null, language: r.original_language, genres: r.genres ?? [], keywords: r.keywords ?? [], tagline: r.tagline, overview: r.overview });

/**
 * The string that gets embedded (SPEC 4.3). Feel first, facts after, and no title: a title in the text makes a short query like "creepy" match films with
 * "Creep" in the name instead of films that feel creepy (measured on the real catalogue). Films are still found by title through search and "like X".
 */
export function embedText(i: TagInput, summary: string | null, moods: string[]): string {
  return `${summary ?? ""} Mood: ${moods.join(", ")}. Genres: ${i.genres.join(", ")}. ${i.tagline ?? ""} ${i.overview ?? ""} Keywords: ${i.keywords.join(", ")}.`.replace(/\s+/g, " ").trim();
}

/** So a film is only re-embedded when its text changes. */
export const hashText = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

export interface EmbedRow {
  id: number;
  text: string;
  hash: string;
  currentHash: string | null;
}

export class EnrichmentStore {
  private readonly sql: Sql;

  constructor(sql: Sql) {
    this.sql = sql;
  }

  /** Films with an overview that have no tags from this prompt version yet, most popular first. */
  async pending(limit: number, force: boolean): Promise<TagInput[]> {
    const rows = await this.sql.unsafe(
      `select ${INPUT_COLS} from movie m left join movie_tag t on t.movie_id = m.id where coalesce(m.overview, '') <> '' and ($1::boolean or t.movie_id is null or t.prompt_version is distinct from $2) order by m.popularity desc nulls last limit $3`,
      [force, PROMPT_VERSION, limit],
    );
    return rows.map(input);
  }

  /** A fixed, stratified sample for comparing providers: mostly normal overviews plus some thin ones, English and Hindi. */
  async pilotSample(n: number): Promise<TagInput[]> {
    const hi = Math.floor(n / 2);
    const en = n - hi;
    const enLong = Math.floor((en * 4) / 5);
    const parts: [string, number, string][] = [["en", enLong, ">="], ["en", en - enLong, "<"], ["hi", Math.floor(hi / 2), ">="], ["hi", hi - Math.floor(hi / 2), "<"]];
    const out: TagInput[] = [];
    for (const [lang, count, op] of parts) {
      const rows = await this.sql.unsafe(
        `select ${INPUT_COLS} from movie m where m.original_language = $1 and coalesce(m.overview, '') <> '' and length(m.overview) ${op} 150 order by md5(m.id::text) limit $2`,
        [lang, count],
      );
      out.push(...rows.map(input));
    }
    return out;
  }

  async saveTags(movieId: number, t: TagResult, model: string) {
    await this.sql`
      insert into movie_tag (movie_id, moods, energy, emotional_intensity, pacing, romance_level, humor, suspense, ending, contexts, summary, confidence, source, model, prompt_version, updated_at)
      values (${movieId}, ${t.moods}::text[], ${t.energy}, ${t.emotionalIntensity}, ${t.pacing}, ${t.romanceLevel}, ${t.humor}::text[], ${t.suspense}, ${t.ending}, ${t.contexts}::text[],
        ${t.summary}, ${t.confidence}, 'llm', ${model}, ${PROMPT_VERSION}, now())
      on conflict (movie_id) do update set moods = excluded.moods, energy = excluded.energy, emotional_intensity = excluded.emotional_intensity,
        pacing = excluded.pacing, romance_level = excluded.romance_level, humor = excluded.humor, suspense = excluded.suspense, ending = excluded.ending,
        contexts = excluded.contexts, summary = excluded.summary, confidence = excluded.confidence, source = 'llm', model = excluded.model,
        prompt_version = excluded.prompt_version, updated_at = now()
      where not movie_tag.reviewed`;
  }

  /** Films whose embedding is missing or was built from different text. Untagged films are included (their text just has no summary or moods); when tags arrive the text changes and they are re-embedded. */
  async needingEmbedding(limit: number): Promise<EmbedRow[]> {
    const rows = await this.sql.unsafe(
      `select ${INPUT_COLS}, t.summary, t.moods, e.input_hash from movie m left join movie_tag t on t.movie_id = m.id left join movie_embedding e on e.movie_id = m.id order by m.popularity desc nulls last`,
    );
    return rows
      .map((r) => {
        const text = embedText(input(r), r.summary, r.moods ?? []);
        return { id: r.id as number, text, hash: hashText(text), currentHash: (r.input_hash as string) ?? null };
      })
      .filter((r) => r.hash !== r.currentHash)
      .slice(0, limit);
  }

  async saveEmbedding(movieId: number, vector: number[], hash: string) {
    await this.sql`
      insert into movie_embedding (movie_id, embedding, input_hash) values (${movieId}, ${vectorLiteral(vector)}::vector, ${hash})
      on conflict (movie_id) do update set embedding = excluded.embedding, input_hash = excluded.input_hash`;
  }
}
