import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyCriteria, sanitize, type Criteria } from "../src/chat/criteria.ts";
import { Explainer } from "../src/chat/explainer.ts";
import type { IntentParser } from "../src/chat/intent.ts";
import { ChatLimits } from "../src/chat/limits.ts";
import { LlmFailure, LlmJson } from "../src/chat/llm-json.ts";
import type { Scored } from "../src/chat/ranker.ts";
import { isVibe, summary } from "../src/chat/service.ts";
import type { EmbeddingClient } from "../src/enrich/embeddings.ts";
import type { TagResult } from "../src/enrich/tagger.ts";
import { movie, put, resetDb, sqlForTests, testApp, vec } from "./fixtures.ts";

const sql = sqlForTests();
const intent = { enabled: true, parse: vi.fn() };
const embeddings = { enabled: true, embed: vi.fn() };
const t = testApp(sql, { intent: intent as unknown as IntentParser, embeddings: embeddings as unknown as EmbeddingClient });
const { chat } = t.services;
const crit = (o: Partial<Criteria> = {}): Criteria => ({ ...emptyCriteria(), ...o });
const tag = (intensity: number, ...moods: string[]): TagResult => ({ moods, energy: 2, emotionalIntensity: intensity, pacing: "moderate", romanceLevel: 1, humor: [], suspense: 1, ending: "unknown", contexts: ["friends"], summary: "A summary of the feel.", confidence: 0.8 });

afterAll(() => sql.end());

async function addFilm(id: number, title: string, lang: string, date: string, runtime: number, genres: string, pop: number, votes: number, avg: number, vector: number[], tags: TagResult | null) {
  await put(t.services, movie(id, title, lang, date, runtime, genres, pop, votes, avg));
  await t.services.enrichStore.saveEmbedding(id, vec(...vector), `h${id}`);
  if (tags) await t.services.enrichStore.saveTags(id, tags, "test");
}

beforeEach(async () => {
  await resetDb(sql);
  await addFilm(1001, "Rainy Sunday", "en", "2025-03-01", 96, "35:Comedy,10749:Romance", 55, 1200, 7.4, [1, 0, 0], tag(1, "relaxing", "heartwarming"));
  await addFilm(1002, "Sunheri Raat", "hi", "2024-06-01", 140, "18:Drama", 30, 800, 7.9, [0, 1, 0], tag(4, "melancholic", "thought-provoking"));
  await addFilm(1003, "Midnight Crawl", "en", "2023-02-02", 101, "53:Thriller,27:Horror", 80, 900, 7.1, [-1, 0, 0], tag(4, "tense", "dark"));
  await addFilm(1004, "Old Classic", "en", "1962-05-05", 88, "18:Drama", 5, 1500, 8.0, [0, -1, 0], null);
  await addFilm(1005, "Laugh Track", "en", "2021-01-01", 110, "35:Comedy,10749:Romance", 40, 700, 6.9, [0.8, 0.2, 0], tag(2, "funny", "romantic"));
  await addFilm(1006, "Dil Ki Baat", "hi", "2019-01-01", 125, "10749:Romance,35:Comedy", 35, 600, 7.0, [0.7, 0.1, 0.2], tag(2, "romantic", "funny"));
  embeddings.enabled = true;
  embeddings.embed.mockReset().mockResolvedValue([vec(1, 0, 0)]);
  intent.enabled = true;
  intent.parse.mockReset();
});

const ids = (r: { results: { film: { id: string } }[] }) => r.results.map((x) => x.film.id);
const ask = (c: Criteria) => {
  intent.parse.mockResolvedValue(c);
  return chat.handle({ message: "a message" });
};

describe("chat", () => {
  it("hard filters are strict", async () => {
    expect(ids(await ask(crit({ languages: ["hi"] }))).sort()).toEqual(["1002", "1006"]);
    expect(ids(await ask(crit({ runtimeMax: 100 }))).sort()).toEqual(["1001", "1004"]);
    expect(ids(await ask(crit({ yearMin: 2024 }))).sort()).toEqual(["1001", "1002"]);
    expect(ids(await ask(crit({ genresInclude: ["Comedy", "Romance"] }))).sort()).toEqual(["1001", "1005", "1006"]);
    expect(ids(await ask(crit({ genresExclude: ["Drama", "Horror"] }))).sort()).toEqual(["1001", "1005", "1006"]);
  });

  it("a rating limit excludes films with no known rating and stricter ones", async () => {
    await sql`update movie set certifications = '{"CA":"R"}' where id = 1003`;
    await sql`update movie set certifications = '{}' where id = 1004`;
    // 1001, 1002, 1005, 1006 are PG; 1003 is R; 1004 has no rating
    expect(ids(await ask(crit({ certificationMax: "PG-13" }))).sort()).toEqual(["1001", "1002", "1005", "1006"]);
  });

  it("a feeling matches by embedding so the closest film comes first", async () => {
    embeddings.embed.mockResolvedValue([vec(-1, 0, 0)]);
    expect(ids(await ask(crit({ vibeText: "something eerie" })))[0]).toBe("1003");
  });

  it("mood tags decide the order of similarly distant films", async () => {
    embeddings.embed.mockResolvedValue([vec(0.01, 0, 0)]);
    const r = await ask(crit({ vibeText: "light and sweet", moods: ["relaxing", "heartwarming"], emotionalIntensityMax: 2 }));
    expect(ids(r)[0]).toBe("1001");
    expect(r.results[0].reasons).toEqual(expect.arrayContaining(["mood: relaxing", "mood: heartwarming"]));
  });

  it("an empty request asks one question and shows what is popular", async () => {
    const r = await ask(crit({ intentType: "clarify" }));
    expect(r.clarification).toBeTruthy();
    expect(r.results.length).toBeGreaterThan(0);
  });

  it("a clarify from the model on a real sentence is searched by that sentence", async () => {
    embeddings.embed.mockResolvedValue([vec(-1, 0, 0)]);
    intent.parse.mockResolvedValue(crit({ intentType: "clarify" }));
    const r = await chat.handle({ message: "something to creep me out" });
    expect(r.clarification).toBeNull();
    expect(ids(r)[0]).toBe("1003"); // nearest to the (stubbed) vector for that sentence
    expect((await chat.handle({ message: "hi" })).clarification).toBeTruthy(); // but a bare greeting still gets the question
  });

  it("short films are left out unless they are asked for", async () => {
    await addFilm(1007, "Tiny Short", "en", "2020-01-01", 12, "16:Animation", 90, 900, 8.0, [0, 0, 1], null);
    expect(ids(await ask(crit({ genresInclude: ["Animation"] })))).not.toContain("1007");
    expect(ids(await ask(crit({ genresInclude: ["Animation"], runtimeMax: 20 })))).toContain("1007");
  });

  it("similar-to a film uses its embedding and never returns itself", async () => {
    const r = await ask(crit({ intentType: "similar_to", similarToTitle: "Rainy Sunday" }));
    expect(ids(r)).not.toContain("1001");
    expect(["1005", "1006"]).toContain(ids(r)[0]); // a film near 1001's vector leads
  });

  it("an unknown title is reported, not invented", async () => {
    const r = await ask(crit({ intentType: "similar_to", similarToTitle: "Qwxzy Nonexistent", vibeText: "warm" }));
    expect(r.notes.some((n) => n.includes("could not find a film called"))).toBe(true);
  });

  it("people are resolved against the catalogue and unknown names are reported", async () => {
    expect(ids(await ask(crit({ people: ["Director 1002"] })))).toEqual(["1002"]);
    const unknown = await ask(crit({ people: ["Nobody Atall"], languages: ["hi"] }));
    expect(unknown.notes.some((n) => n.includes("Nobody Atall"))).toBe(true);
    expect(ids(unknown).sort()).toEqual(["1002", "1006"]); // the unknown name is dropped, the rest of the request still applies
  });

  it("excluded ids never come back", async () => {
    intent.parse.mockResolvedValue(crit({ languages: ["en"] }));
    const r = await chat.handle({ message: "more", excludeIds: [1001, 1003] });
    expect(ids(r)).not.toContain("1001");
    expect(ids(r)).not.toContain("1003");
  });

  it("if the model fails the message is searched by feeling and the user is told", async () => {
    intent.parse.mockRejectedValue(new LlmFailure("boom"));
    embeddings.embed.mockResolvedValue([vec(-1, 0, 0)]);
    const r = await chat.handle({ message: "creepy night in" });
    expect(ids(r)[0]).toBe("1003");
    expect(r.notes.some((n) => n.includes("searched by the feeling"))).toBe(true);
  });

  it("surprise me returns films without any filters", async () => {
    expect((await ask(crit({ intentType: "surprise" }))).results.length).toBeGreaterThan(0);
  });

  it("the reply describes the search from the criteria, not from the model", async () => {
    const r = await ask(crit({ languages: ["hi"], runtimeMax: 180, moods: ["romantic"] }));
    expect(r.reply).toContain("Hindi");
    expect(r.reply).toContain("romantic mood");
    expect(r.reply).toContain("under 3 hours");
  });

  it("explanations are templated facts when the model is unavailable and every result has one", async () => {
    const r = await ask(crit({ languages: ["hi"], runtimeMax: 130 }));
    for (const x of r.results) expect(x.explanation).toBeTruthy();
  });

  it("the chat endpoint validates, logs and limits", async () => {
    intent.parse.mockResolvedValue(crit({ languages: ["en"] }));
    const post = (body: unknown) => t.call("POST", "/api/chat", { body, headers: { "x-forwarded-for": "10.0.0.1" } });
    expect((await post({ message: "  " })).status).toBe(400);
    expect((await post({ message: "x".repeat(401) })).status).toBe(400);
    const ok = await post({ message: "english films" });
    expect(ok.status).toBe(200);
    expect(ok.json.results.length).toBeGreaterThan(0);
    expect(ok.json.criteria.languages[0]).toBe("en");
    expect((await sql`select count(*)::int as n from chat_log where message = 'english films'`)[0].n).toBe(1);
    intent.enabled = false;
    expect((await post({ message: "hi" })).status).toBe(503);
  });

  it("removing a chip re-runs the edited criteria without the model parsing anything", async () => {
    const body = { criteria: { intentType: "search", languages: ["hi"], genresInclude: [], genresExclude: [], people: [], moods: [], humor: [], novelty: "low" }, excludeIds: [1006] };
    const r = await t.call("POST", "/api/chat/search", { body, headers: { "x-forwarded-for": "10.0.0.2" } });
    expect(r.status).toBe(200);
    expect(r.json.results).toHaveLength(1);
    expect(r.json.results[0].film.id).toBe("1002");
    expect((await t.call("POST", "/api/chat/search", { body: { message: "x" } })).status).toBe(400);
    expect(intent.parse).not.toHaveBeenCalled();
  });

  it("client criteria are sanitised before use", () => {
    const clean = sanitize({ intentType: "search", languages: ["hi", "xx"], genresInclude: ["Comedy", "DROP TABLE"], runtimeMin: 9999, certificationMax: "NC-99", moods: ["funny", "nonsense"], energyMax: 9, ending: "cliffhanger", novelty: "extreme" });
    expect(clean.languages).toEqual(["hi"]);
    expect(clean.genresInclude).toEqual(["Comedy"]);
    expect(clean.runtimeMin).toBeNull();
    expect(clean.certificationMax).toBeNull();
    expect(clean.moods).toEqual(["funny"]);
    expect(clean.energyMax).toBeNull();
    expect(clean.ending).toBeNull();
    expect(clean.novelty).toBe("low");
  });

  it("the limiter stops one person and then everyone", async () => {
    const limits = new ChatLimits(sql, 2, 3, 1);
    await limits.check({ key: "user:a" });
    await limits.check({ key: "user:a" });
    await expect(limits.check({ key: "user:a" })).rejects.toThrow(/used today/);
    await limits.check({ key: "address:b", shared: true }); // third message overall
    await expect(limits.check({ key: "user:c" })).rejects.toThrow(/resting/); // total cap
    expect((await sql`select key, n from chat_usage order by key`).map((r) => [r.key, r.n])).toEqual([["all", 3], ["user:a", 2], ["user:c", 0]]);
  });

  it("limits hold across instances of the api, and under a burst", async () => {
    const one = new ChatLimits(sql, 3, 100, 1);
    const two = new ChatLimits(sql, 3, 100, 1);
    const tries = await Promise.allSettled(Array.from({ length: 10 }, (_, i) => (i % 2 ? one : two).check({ key: "user:a" })));
    expect(tries.filter((x) => x.status === "fulfilled")).toHaveLength(3);
    expect(await one.maySearch()).toBe(true);
    await one.searched(1);
    expect(await two.maySearch()).toBe(false);
  });

  it("counts a vouched-for visitor by their own address, kept scrambled", async () => {
    intent.parse.mockResolvedValue(crit({ languages: ["en"] }));
    const withSecret = testApp(sql, { intent: intent as unknown as IntentParser, embeddings: embeddings as unknown as EmbeddingClient });
    withSecret.cfg.chat.proxySecret = "s3cret";
    const post = (headers: Record<string, string>) => withSecret.call("POST", "/api/chat", { body: { message: "english films" }, headers });
    await post({ "x-visitor-ip": "203.0.113.9", "x-proxy-secret": "s3cret", "x-forwarded-for": "10.9.9.9" });
    await post({ "x-visitor-ip": "203.0.113.10", "x-proxy-secret": "wrong", "x-forwarded-for": "10.9.9.9" }); // not vouched for
    const keys = (await sql`select key from chat_usage order by key`).map((r) => r.key as string);
    expect(keys).toHaveLength(2);
    expect(keys[1]).toMatch(/^visitor:[\w-]{40,}$/);
    expect(keys.join()).not.toContain("203.0.113");
  });

  it("isVibe and summary read plainly", () => {
    expect(isVibe("hi")).toBe(false);
    expect(isVibe("a warm hug")).toBe(true);
    expect(summary(crit({ genresInclude: ["Comedy"], runtimeMax: 95 }), 1)).toBe("Here is 1 film: comedy, under 95 min.");
    expect(summary(crit({ yearMin: 2000, yearMax: 2009 }), 0)).toBe("Nothing matched: 2000 to 2009.");
  });
});

const scored = (id: number, title: string): Scored => ({
  candidate: { id, title, year: 2020, runtime: 100, language: "en", genres: ["Comedy"], moods: ["funny"], energy: 2, intensity: 2, romance: 1, humor: [], suspense: 1, ending: "unknown", contexts: [], confidence: 0.8, voteAverage: 7.5, voteCount: 2000, popularity: 10, similarity: null, embedding: null, summary: "A funny one.", countries: [] },
  score: 0.5,
  reasons: ["mood: funny", "100 min, under 120"],
});
const llmAnswering = (answer: unknown) => ({ enabled: true, call: async () => answer }) as unknown as LlmJson;

describe("explainer", () => {
  it("uses the model's sentences for films it was given and ignores invented ids", async () => {
    const e = new Explainer(llmAnswering({ explanations: [{ id: 1, text: "A light comedy that fits your short evening." }, { id: 999, text: "Injected film." }] }));
    const out = await e.explain("something funny", [scored(1, "A"), scored(2, "B")]);
    expect([...out.keys()].sort()).toEqual([1, 2]);
    expect(out.get(1)).toBe("A light comedy that fits your short evening.");
    expect(out.get(2)!.startsWith("Fits because:")).toBe(true); // the model skipped it, so the template covers it
  });

  it("falls back to templates when the model fails or is off", async () => {
    const failing = { enabled: true, call: async () => { throw new LlmFailure("down"); } } as unknown as LlmJson;
    expect((await new Explainer(failing).explain("x", [scored(1, "A")])).get(1)).toBe("Fits because: mood: funny; 100 min, under 120.");
    const off = { enabled: false } as unknown as LlmJson;
    expect((await new Explainer(off).explain("x", [scored(1, "A")])).get(1)!.startsWith("Fits because")).toBe(true);
  });

  it("overlong or empty sentences are rejected", async () => {
    const e = new Explainer(llmAnswering({ explanations: [{ id: 1, text: "x".repeat(300) }, { id: 2, text: "  " }] }));
    const out = await e.explain("x", [scored(1, "A"), scored(2, "B")]);
    expect(out.get(1)!.startsWith("Fits because")).toBe(true);
    expect(out.get(2)!.startsWith("Fits because")).toBe(true);
  });
});

describe("llm json", () => {
  const schema = { type: "object", properties: { a: { type: "string" } }, required: ["a"], additionalProperties: false };
  const provider = (key: string) => ({ apiKey: key, model: "m", baseUrl: "https://cerebras.test/v1" });

  it("when Claude is not configured the Cerebras fallback answers", async () => {
    const fetchImpl = (async () => new Response(JSON.stringify({ choices: [{ message: { content: '{"a":"hello"}' } }] }))) as unknown as typeof fetch;
    const llm = new LlmJson(provider(""), provider("csk"), fetchImpl);
    expect(llm.enabled).toBe(true);
    expect((await llm.call("sys", "user", schema, 100)).a).toBe("hello");
  });

  it("with no provider at all it is disabled and fails clearly", async () => {
    const llm = new LlmJson(provider(""), provider(""));
    expect(llm.enabled).toBe(false);
    await expect(llm.call("s", "u", schema, 10)).rejects.toBeInstanceOf(LlmFailure);
  });
});
