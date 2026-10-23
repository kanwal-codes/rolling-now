import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { schema } from "../src/enrich/vocabulary.ts";
import { EmbeddingClient, DIMENSIONS } from "../src/enrich/embeddings.ts";
import { OpenAiCompatTagger, TagFailure, normalizeTags, type TagResult } from "../src/enrich/tagger.ts";
import { simplify } from "../src/llm.ts";
import { movie, put, resetDb, sqlForTests, testApp, vec } from "./fixtures.ts";

describe("tag validator", () => {
  it("a well-formed answer passes through", () => {
    const t = normalizeTags({ moods: ["funny", "romantic"], energy: 2, emotional_intensity: 2, pacing: "fast", romance_level: 3, humor: ["dry"], suspense: 0, ending: "happy", contexts: ["date_night"], summary: "A light romance.", confidence: 0.8 });
    expect(t.moods).toEqual(["funny", "romantic"]);
    expect(t.energy).toBe(2);
    expect(t.pacing).toBe("fast");
    expect(t.ending).toBe("happy");
    expect(t.confidence).toBe(0.8);
  });

  it("values outside the vocabulary are dropped, not stored", () => {
    const t = normalizeTags({ moods: ["funny", "spooky", "FUNNY", "dark", "tense", "eerie", "relaxing"], pacing: "glacial", humor: ["witty"], ending: "cliffhanger", contexts: ["date_night", "commute"], summary: "x", confidence: 0.5 });
    expect(t.moods).toEqual(["funny", "dark", "tense", "eerie"]); // unknown and duplicate dropped, capped at four
    expect(t.pacing).toBeNull();
    expect(t.humor).toEqual([]);
    expect(t.ending).toBe("unknown");
    expect(t.contexts).toEqual(["date_night"]);
  });

  it("numbers out of range become unknown and confidence is clamped", () => {
    const t = normalizeTags({ moods: [], energy: 7, emotional_intensity: 0, romance_level: 4, suspense: -1, summary: "x", confidence: 3 });
    expect([t.energy, t.emotionalIntensity, t.romanceLevel, t.suspense]).toEqual([null, null, null, null]);
    expect(t.confidence).toBe(1);
  });

  it("missing or wrong-typed fields degrade to null or empty", () => {
    const t = normalizeTags({ moods: "funny", energy: "high", summary: 42 });
    expect(t.moods).toEqual([]);
    expect(t.energy).toBeNull();
    expect(t.summary).toBeNull();
    expect(t.confidence).toBe(0);
    expect(t.ending).toBe("unknown");
  });

  it("the schema only allows the vocabulary", () => {
    const s = schema() as any;
    expect(Object.keys(s.properties)).toEqual(expect.arrayContaining(["moods", "energy", "emotional_intensity", "pacing", "romance_level", "humor", "suspense", "ending", "contexts", "summary", "confidence"]));
    expect(s.additionalProperties).toBe(false);
    const flat = JSON.stringify(simplify(schema()));
    expect(flat).not.toContain("maxItems");
    expect(flat).not.toContain("minimum");
    expect(flat).toContain("integer");
  });
});

const sql = sqlForTests();
const t = testApp(sql);
const { enrichStore: store } = t.services;
afterAll(() => sql.end());
beforeEach(async () => {
  await resetDb(sql);
  await put(t.services, movie(1001, "Rainy Sunday", "en", "2025-03-01", 96, "35:Comedy,10749:Romance", 55.5, 1200, 7.4));
  await put(t.services, movie(1002, "Sunheri Raat", "hi", "2024-06-01", 140, "18:Drama", 30, 800, 7.9));
});

const tags = (summary: string, ...moods: string[]): TagResult => ({ moods, energy: 2, emotionalIntensity: 2, pacing: "fast", romanceLevel: 1, humor: ["dry"], suspense: 1, ending: "unknown", contexts: ["friends"], summary, confidence: 0.7 });
const ids = (rows: { id: number }[]) => rows.map((r) => r.id);

describe("enrichment store", () => {
  it("pending lists untagged films and saving tags removes them from the queue", async () => {
    expect(ids(await store.pending(10, false))).toEqual([1001, 1002]);
    await store.saveTags(1001, tags("A light comedy.", "funny", "romantic"), "test-model");
    expect(ids(await store.pending(10, false))).toEqual([1002]);
    expect(await store.pending(10, true)).toHaveLength(2); // force re-queues everything
    const [row] = await sql`select moods, model, prompt_version, source, summary from movie_tag where movie_id = 1001`;
    expect(row).toMatchObject({ moods: ["funny", "romantic"], model: "test-model", prompt_version: "v1", source: "llm", summary: "A light comedy." });
  });

  it("human-reviewed tags are never overwritten", async () => {
    await store.saveTags(1001, tags("Original.", "funny"), "m1");
    await sql`update movie_tag set reviewed = true where movie_id = 1001`;
    await store.saveTags(1001, tags("Overwritten?", "dark"), "m2");
    expect((await sql`select summary from movie_tag where movie_id = 1001`)[0].summary).toBe("Original.");
  });

  it("embeddings are stored and only rebuilt when the text changes", async () => {
    await store.saveTags(1001, tags("A light comedy.", "funny"), "m");
    const first = await store.needingEmbedding(10);
    expect(ids(first).sort()).toEqual([1001, 1002]); // untagged films are embedded too
    const tagged = first.find((r) => r.id === 1001)!;
    expect(tagged.text.startsWith("A light comedy.")).toBe(true);
    expect(tagged.text).toContain("Mood: funny");
    expect(tagged.text).toContain("Genres: Comedy, Romance");
    expect(tagged.text).not.toContain("(2025)");

    for (const r of first) await store.saveEmbedding(r.id, vec(1), r.hash);
    expect(await store.needingEmbedding(10)).toEqual([]);

    await store.saveTags(1001, tags("A different summary.", "funny"), "m"); // text changes, so it is stale again
    expect(ids(await store.needingEmbedding(10))).toEqual([1001]);
    await store.saveTags(1002, tags("Now tagged.", "melancholic"), "m"); // an untagged film that gets tags is re-embedded
    expect(ids(await store.needingEmbedding(10)).sort()).toEqual([1001, 1002]);
  });

  it("the pilot sample is stratified and stable", async () => {
    const a = await store.pilotSample(4);
    expect(ids(await store.pilotSample(4)).sort()).toEqual(ids(a).sort());
    expect(a.map((x) => x.language)).toEqual(expect.arrayContaining(["en", "hi"]));
  });
});

const reply = (body: unknown, init: ResponseInit = {}) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status: 200, ...init });
const input = { id: 1, title: "T", year: 2020, language: "en", genres: ["Comedy"], keywords: [], tagline: "", overview: "An overview." };
const provider = { apiKey: "key-123", model: "gpt-oss-120b", baseUrl: "https://cerebras.test/v1" };

describe("model clients", () => {
  it("the OpenAI-compatible tagger sends the schema and parses the answer", async () => {
    const seen: { url: string; auth: string | null; body: string }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      seen.push({ url, auth: new Headers(init.headers).get("authorization"), body: String(init.body) });
      return reply({
        choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ moods: ["funny", "made-up"], energy: 2, emotional_intensity: 2, pacing: "fast", romance_level: 1, humor: [], suspense: 0, ending: "unknown", contexts: ["friends"], summary: "Light.", confidence: 0.7 }) } }],
        usage: { prompt_tokens: 900, completion_tokens: 120 },
      });
    }) as unknown as typeof fetch;
    const r = await new OpenAiCompatTagger(provider, fetchImpl).tag(input);
    expect(r.tags.moods).toEqual(["funny"]); // "made-up" is outside the vocabulary
    expect([r.inputTokens, r.outputTokens]).toEqual([900, 120]);
    expect(seen[0].url).toBe("https://cerebras.test/v1/chat/completions");
    expect(seen[0].auth).toBe("Bearer key-123");
    expect(seen[0].body).toContain('"json_schema"');
  });

  it("an empty or non-JSON completion is a tag failure, not a crash", async () => {
    const answers = [{ choices: [{ finish_reason: "length", message: { content: "" } }] }, { choices: [{ message: { content: "sorry, I cannot" } }] }];
    const tagger = new OpenAiCompatTagger({ ...provider, apiKey: "k" }, (async () => reply(answers.shift())) as unknown as typeof fetch);
    await expect(tagger.tag(input)).rejects.toThrow(/empty/);
    await expect(tagger.tag(input)).rejects.toThrow(/not JSON/);
    await expect(Promise.reject(new TagFailure("x"))).rejects.toBeInstanceOf(TagFailure);
  });

  it("the embedding client batches and checks dimensions", async () => {
    const good = Array(DIMENSIONS).fill(0.5);
    const answers = [{ data: [{ embedding: good }, { embedding: good }] }, { data: [{ embedding: [0.1, 0.2] }] }];
    const client = new EmbeddingClient({ apiKey: "k", model: "text-embedding-3-small", baseUrl: "https://openai.test/v1" }, (async () => reply(answers.shift())) as unknown as typeof fetch);
    const out = await client.embed(["a", "b"]);
    expect(out).toHaveLength(2);
    expect(out[0]).toHaveLength(DIMENSIONS);
    await expect(client.embed(["c"])).rejects.toThrow(/dimensions/);
  });

  it("the embedding client retries rate limits", async () => {
    const good = Array(DIMENSIONS).fill(0.5);
    const answers = [new Response("slow down", { status: 429, headers: { "retry-after": "0" } }), reply({ data: [{ embedding: good }] })];
    const client = new EmbeddingClient({ apiKey: "k", model: "m", baseUrl: "https://openai.test/v1" }, (async () => answers.shift()) as unknown as typeof fetch);
    expect(await client.embed(["a"])).toHaveLength(1);
  });
});
