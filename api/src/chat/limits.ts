import { isoDate } from "../dates.ts";
import { HttpError } from "../http.ts";

/**
 * Daily limits on the chat: per client and in total (a spend cap). ponytail: in memory, one instance, resets at midnight of the server
 * clock; move to the database or Redis if the api is ever scaled out. Set hard monthly caps in the Anthropic and OpenAI consoles as well.
 */
export class ChatLimits {
  private readonly perClient: number;
  private readonly total: number;
  private counts = new Map<string, number>();
  private day = isoDate(new Date());

  constructor(perClient: number, total: number) {
    this.perClient = perClient;
    this.total = total;
  }

  check(client: string) {
    const today = isoDate(new Date());
    if (today !== this.day) {
      this.counts.clear();
      this.day = today;
    }
    // A rejected request costs nothing, so it must not use up anyone's budget.
    const mine = (this.counts.get(client) ?? 0) + 1;
    if (mine > this.perClient) throw new HttpError(429, "You have used today's chat messages. Search still works, and chat resets tomorrow.");
    const everyone = (this.counts.get("*") ?? 0) + 1;
    if (everyone > this.total) throw new HttpError(429, "Chat is resting for today. Try again tomorrow, or use search.");
    this.counts.set(client, mine);
    this.counts.set("*", everyone);
  }
}
