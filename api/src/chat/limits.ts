import { isoDate } from "../dates.ts";
import type { Sql } from "../db.ts";
import { HttpError } from "../http.ts";

/** Who a message is counted against. shared: the key may stand for many people at once (see clientOf in app.ts). */
export interface Client {
  key: string;
  shared?: boolean;
}

const USED_UP = "You have used today's chat messages. Search still works, and chat resets tomorrow.";
const RESTING = "Chat is resting for today. Try again tomorrow, or use search.";

/**
 * Daily limits on the chat: per person, in total (a spend cap) and on paid web searches. Counts live in the database, so every instance of the api sees the
 * same ones; days are the server's. ponytail: a shared key is counted in memory instead, as before, because holding many visitors to one durable allowance
 * would lock them all out. Set hard monthly caps in the Anthropic and OpenAI consoles as well.
 */
export class ChatLimits {
  private readonly sql: Sql;
  private readonly perClient: number;
  private readonly total: number;
  private readonly searches: number;
  private memory = new Map<string, number>();
  private day = isoDate(new Date());

  constructor(sql: Sql, perClient: number, total: number, searches: number) {
    this.sql = sql;
    this.perClient = perClient;
    this.total = total;
    this.searches = searches;
  }

  /** Counts one message, or throws 429. A rejected message costs nothing, so it uses up nobody's allowance. */
  async check(client: Client) {
    const day = this.today();
    const mine = this.memory.get(client.key) ?? 0;
    if (client.shared) {
      if (mine >= this.perClient) throw new HttpError(429, USED_UP);
      this.memory.set(client.key, mine + 1); // before anything waits, so a burst cannot slip past
    } else if (!(await this.take(day, client.key, this.perClient))) {
      throw new HttpError(429, USED_UP);
    }
    if (await this.take(day, "all", this.total)) return;
    if (client.shared) this.memory.set(client.key, mine);
    else await this.sql`update chat_usage set n = n - 1 where day = ${day} and key = ${client.key}`;
    throw new HttpError(429, RESTING);
  }

  /** ponytail: read before a turn and added after, so turns running at once can overshoot by a few searches. */
  async maySearch(): Promise<boolean> {
    const [r] = await this.sql`select n from chat_usage where day = ${this.today()} and key = 'search'`;
    return (r?.n ?? 0) < this.searches;
  }

  async searched(n: number) {
    await this.sql`insert into chat_usage (day, key, n) values (${this.today()}, 'search', ${n}) on conflict (day, key) do update set n = chat_usage.n + excluded.n`;
  }

  private today() {
    const today = isoDate(new Date());
    if (today !== this.day) {
      this.memory.clear();
      this.day = today;
    }
    return today;
  }

  /** Adds one to a count that is still under max. */
  private async take(day: string, key: string, max: number): Promise<boolean> {
    if (max < 1) return false;
    const rows = await this.sql`insert into chat_usage (day, key, n) values (${day}, ${key}, 1) on conflict (day, key) do update set n = chat_usage.n + 1 where chat_usage.n < ${max} returning n`;
    return rows.length > 0;
  }
}
