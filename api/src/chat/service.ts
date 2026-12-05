import type { Catalog } from "../catalog/catalog.ts";
import type { Film } from "../catalog/views.ts";
import type { RankingWeights } from "../config.ts";
import type { Sql } from "../db.ts";
import { badRequest } from "../http.ts";
import type { EmbeddingClient } from "../enrich/embeddings.ts";
import { CLARIFY, emptyCriteria, isEmptyRequest, sanitize, SEARCH, SURPRISE, withPreferences, type Criteria } from "./criteria.ts";
import type { Explainer } from "./explainer.ts";
import { crisisReply, inDistress, sensitive } from "./guard.ts";
import type { IntentParser } from "./intent.ts";
import { NO_ONE, personalised, type PersonContext } from "./person.ts";
import { Ranker, type Candidate, type Scored } from "./ranker.ts";
import type { Availability, Retrieval } from "./retrieval.ts";

export const RESULTS = 8;

export interface ChatRequest {
  message: string;
  criteria?: Partial<Criteria> | null;
  excludeIds?: number[] | null;
}

export interface Who {
  me?: PersonContext;
  user?: string | null;
  /** Set when something said earlier in the conversation means this message must not be stored either. */
  unlogged?: boolean;
}

export interface Result {
  film: Film;
  reasons: string[];
  explanation: string | null;
  moods: string[];
}

export interface ChatResponse {
  criteria: Criteria;
  reply: string;
  results: Result[];
  clarification: string | null;
  notes: string[];
}

export interface Found {
  criteria: Criteria;
  chosen: Scored[];
}

/**
 * Conversational discovery (SPEC 5.1). The model translates the message into Criteria and phrases explanations; the catalogue is the source of
 * every film fact and ranking is plain code. The server is stateless: the client sends the previous Criteria back with each message.
 */
export class ChatService {
  private readonly intent: IntentParser;
  private readonly retrieval: Retrieval;
  private readonly explainer: Explainer;
  private readonly embeddings: EmbeddingClient;
  private readonly catalog: Catalog;
  private readonly sql: Sql;
  private readonly ranker: Ranker;

  constructor(intent: IntentParser, retrieval: Retrieval, explainer: Explainer, embeddings: EmbeddingClient, catalog: Catalog, sql: Sql, weights: RankingWeights) {
    this.intent = intent;
    this.retrieval = retrieval;
    this.explainer = explainer;
    this.embeddings = embeddings;
    this.catalog = catalog;
    this.sql = sql;
    this.ranker = new Ranker(weights);
  }

  get enabled() {
    return this.intent.enabled;
  }

  /** who: the signed-in person and what we know about them, when the conversational guide falls back to this. */
  async handle(req: ChatRequest, who: Who = {}): Promise<ChatResponse> {
    // This path cannot judge how someone is doing, so words like these get a fixed reply: no films, no model, nothing stored.
    if (inDistress(req.message)) return { criteria: emptyCriteria(), reply: crisisReply(req.message), results: [], clarification: null, notes: [] };
    const notes: string[] = [];
    const previous = req.criteria ? sanitize(req.criteria) : null;
    let c: Criteria;
    try {
      c = await this.intent.parse(req.message, previous);
    } catch (e) {
      console.warn(`Intent parsing failed, searching by feel instead: ${(e as Error).message}`);
      c = { ...emptyCriteria(), vibeText: req.message };
      notes.push("I could not fully understand that, so I searched by the feeling in your message.");
    }
    const hidden = exclude(req.excludeIds);
    who.me?.seen.forEach((id) => hidden.add(id));
    return this.run(c, req.message, hidden, notes, who);
  }

  /** Re-runs a search from edited criteria (the client removed a filter chip). No intent parsing; the criteria are sanitised first. */
  async search(req: ChatRequest): Promise<ChatResponse> {
    if (!req.criteria) throw badRequest("criteria are required");
    const c = sanitize(req.criteria);
    return this.run(c, summary(c, 0), exclude(req.excludeIds), []);
  }

  private async run(c: Criteria, message: string, exclude: Set<number>, notes: string[], who: Who = {}): Promise<ChatResponse> {
    if ((c.intentType === CLARIFY || isEmptyRequest(c)) && !isVibe(message)) return this.clarify(c, message, exclude, notes, who);
    if (isEmptyRequest(c) || c.intentType === CLARIFY) {
      // The model said "clarify" for a message that says something real. Models do this for feelings ("a warm hug after a terrible day"), so search by it.
      c = { ...c, intentType: SEARCH, vibeText: message, clarification: null };
    }
    const found = await this.find(c, who.me ?? NO_ONE, exclude, notes, null);
    if (!found.chosen.length) {
      return { criteria: found.criteria, reply: `I could not find films matching that. ${loosenHint(found.criteria)}`, results: [], clarification: null, notes };
    }
    return this.respond(found.criteria, message, found.chosen, notes, who);
  }

  /**
   * Retrieval and ranking for one request, shared by the one-shot chat and the conversational agent: hard filters in SQL, nearest films to the feeling (or
   * to the person's taste when there is no feeling), ranking with their taste, then a diverse top list. Their seen films are never returned.
   */
  async find(c: Criteria, me: PersonContext, exclude: Set<number>, notes: string[], avail: Availability | null): Promise<Found> {
    me.seen.forEach((id) => exclude.add(id));
    c = withPreferences(c, me.prefs); // what they told us they avoid, as defaults the request itself can override
    let query: number[] | null = null;
    let feel = c.vibeText?.trim() ?? "";
    if (c.similarToTitle != null) {
      const { exact, close } = await this.retrieval.matchTitle(c.similarToTitle);
      if (exact.length) {
        exclude.add(exact[0].id);
        query = await this.retrieval.embeddingOf(exact[0].id);
      } else {
        // never swap in a look-alike: say so, and search by what the name suggests instead
        notes.push(`I could not find a film called "${c.similarToTitle}".` + (close ? ` Did you mean ${close.title} (${close.year})?` : ""));
        feel ||= `a film like ${c.similarToTitle}`;
      }
    }
    if (query == null && feel !== "" && this.embeddings.enabled) {
      try {
        query = (await this.embeddings.embed([feel]))[0];
      } catch (e) {
        console.warn(`Could not embed the feeling: ${(e as Error).message}`);
      }
    }

    const people = await this.retrieval.resolvePeople(c.people);
    for (const missing of await this.retrieval.unresolvedPeople(c.people, people)) notes.push(`I could not find anyone called "${missing}".`);
    if (c.people.length && !people.length) c = { ...c, people: [] };
    const without = await this.retrieval.resolvePeople(c.peopleExclude);
    for (const missing of await this.retrieval.unresolvedPeople(c.peopleExclude, without)) notes.push(`I could not find anyone called "${missing}", so nothing was left out for that name.`);
    if (c.peopleExclude.length && !without.length) c = { ...c, peopleExclude: [] };

    const surprise = c.intentType === SURPRISE;
    // With no feeling or film to match, start from the films nearest this person's taste rather than simply the most popular.
    const byTaste = query == null && !surprise && personalised(me) && me.taste!.vector != null;
    const order = byTaste ? me.taste!.vector : query;
    let candidates = await this.retrieval.candidates(c, people, order, exclude, false, surprise, avail, without);
    if (candidates.length < RESULTS && c.genresInclude.length > 1) {
      candidates = await this.retrieval.candidates(c, people, order, exclude, true, surprise, avail, without);
      notes.push(`Few films match all of ${c.genresInclude.join(" and ")}, so I included films matching either.`);
    }
    if (byTaste) candidates = candidates.map((x) => ({ ...x, similarity: null })); // ordered by taste, but scored by the taste term, not as a feeling match
    if (!candidates.length) return { criteria: c, chosen: [] };

    const likedFilms = await this.retrieval.filmsWithPeople(me.prefs.likePeople.map((p) => p.id), candidates.map((x) => x.id));
    const ranked = this.ranker.score(candidates, c, await this.retrieval.catalogueMean(), me.taste, me.prefs, likedFilms);
    return { criteria: c, chosen: surprise ? sample(ranked, RESULTS) : await this.pick(ranked) };
  }

  private async clarify(c: Criteria, message: string, exclude: Set<number>, notes: string[], who: Who): Promise<ChatResponse> {
    const popular = await this.retrieval.candidates(emptyCriteria(), [], null, exclude, false, false);
    const chosen = await this.pick(this.ranker.score(popular, emptyCriteria(), await this.retrieval.catalogueMean()));
    const question = c.clarification ?? "What are you in the mood for? A feeling, a genre, a language or a length all work.";
    const done = await this.respond(c, message, chosen, notes, who);
    return { criteria: done.criteria, reply: `${question} Meanwhile, here is what is popular.`, results: done.results, clarification: question, notes };
  }

  /** Diversified top results with embeddings loaded for the redundancy check. */
  private async pick(ranked: Scored[]): Promise<Scored[]> {
    const head = ranked.slice(0, 60);
    const vectors = await this.retrieval.embeddings(head.map((s) => s.candidate.id));
    const withVectors = head.map((s): Scored => ({ ...s, candidate: { ...s.candidate, embedding: vectors.get(s.candidate.id) ?? null } as Candidate }));
    return this.ranker.diversify(withVectors, RESULTS);
  }

  private async respond(c: Criteria, message: string, chosen: Scored[], notes: string[], who: Who): Promise<ChatResponse> {
    const explanations = await this.explainer.explain(message, chosen);
    const ids = chosen.map((s) => s.candidate.id);
    const films = new Map((await this.catalog.films(ids)).map((f) => [f.id, f]));
    const results: Result[] = [];
    for (const s of chosen) {
      const film = films.get(String(s.candidate.id));
      if (film) results.push({ film, reasons: s.reasons, explanation: explanations.get(s.candidate.id) ?? null, moods: s.candidate.moods ?? [] });
    }
    if (!who.unlogged) await this.log(message, c, ids, who.user ?? null);
    return { criteria: c, reply: summary(c, results.length), results, clarification: null, notes };
  }

  private async log(message: string, c: Criteria, ids: number[], user: string | null) {
    if (sensitive(message, JSON.stringify(c))) return; // the criteria can repeat their words
    try {
      await this.sql`insert into chat_log (user_id, message, criteria, result_ids) values (${user}, ${message}, ${JSON.stringify(c)}::text::jsonb, ${ids}::int[])`;
    } catch (e) {
      console.warn(`Could not write chat_log: ${(e as Error).message}`);
    }
  }
}

const exclude = (ids: number[] | null | undefined) => new Set((Array.isArray(ids) ? ids.filter((i) => typeof i === "number") : []).slice(-300));

/** Surprise me: weighted random draw from the top 30 instead of a fixed top 8. */
function sample(ranked: Scored[], n: number): Scored[] {
  const pool = ranked.slice(0, 30);
  const out: Scored[] = [];
  while (out.length < n && pool.length) {
    const total = pool.reduce((s, x) => s + x.score + 0.1, 0);
    let r = Math.random() * total;
    for (let i = 0; i < pool.length; i++) {
      r -= pool[i].score + 0.1;
      if (r <= 0) {
        out.push(pool.splice(i, 1)[0]);
        break;
      }
    }
  }
  return out;
}

/** Three or more words is a sentence about what they want, not "hi". */
export const isVibe = (message: string | null | undefined) => !!message && message.trim().split(/\s+/).length >= 3;

const hours = (minutes: number) => (minutes >= 120 && minutes % 60 === 0 ? `${minutes / 60} hours` : `${minutes} min`);

/** A plain description of what was searched, built from the criteria (not by the model), so it is always accurate. */
export function summary(c: Criteria, count: number): string {
  const parts: string[] = [];
  if (c.languages.length) parts.push(c.languages.map((l) => (l === "hi" ? "Hindi" : "English")).join(" or "));
  if (c.genresInclude.length) parts.push(c.genresInclude.join(" ").toLowerCase());
  if (c.moods.length) parts.push(`${c.moods.join(" and ")} mood`);
  if (c.runtimeMax != null) parts.push(`under ${hours(c.runtimeMax)}`);
  if (c.runtimeMin != null) parts.push(`over ${hours(c.runtimeMin)}`);
  if (c.yearMin != null && c.yearMax != null) parts.push(`${c.yearMin} to ${c.yearMax}`);
  else if (c.yearMin != null) parts.push(`since ${c.yearMin}`);
  else if (c.yearMax != null) parts.push(`up to ${c.yearMax}`);
  if (c.certificationMax != null) parts.push(`rated ${c.certificationMax} or lower`);
  if (c.people.length) parts.push(`with ${c.people.join(" and ")}`);
  if (c.peopleExclude.length) parts.push(`without ${c.peopleExclude.join(" or ")}`);
  if (c.similarToTitle != null) parts.push(`like ${c.similarToTitle}`);
  if (c.vibeText != null && !parts.length) parts.push(c.vibeText);
  if (c.intentType === SURPRISE) parts.push("a surprise");
  const what = parts.length ? `: ${parts.join(", ")}` : "";
  return count === 0 ? `Nothing matched${what}.` : `Here ${count === 1 ? "is 1 film" : `are ${count} films`}${what}.`;
}

function loosenHint(c: Criteria): string {
  const filters: string[] = [];
  if (c.certificationMax != null) filters.push("the rating limit");
  if (c.runtimeMax != null) filters.push("the length");
  if (c.yearMin != null || c.yearMax != null) filters.push("the years");
  if (c.genresInclude.length > 1) filters.push("one of the genres");
  return filters.length ? `Try loosening ${filters.join(" or ")}.` : "Try describing it differently.";
}
