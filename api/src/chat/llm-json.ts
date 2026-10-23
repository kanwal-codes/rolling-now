import Anthropic from "@anthropic-ai/sdk";
import { configured, type Provider } from "../config.ts";
import { LlmFailure, postJson, simplify } from "../llm.ts";

const PAUSE_MS = 10 * 60 * 1000;

export { LlmFailure };

const parse = (text: string): any => {
  if (!text.trim()) throw new LlmFailure("empty answer");
  try {
    return JSON.parse(text);
  } catch {
    throw new LlmFailure("answer was not JSON");
  }
};

/**
 * One structured-output call. Claude is the primary model (thinking off, effort low: these are small translation tasks). If Claude is unavailable
 * (no key, no credit, an outage) the same request goes to Cerebras, so chat keeps working. After a billing or auth failure Claude is skipped for
 * ten minutes rather than tried on every request.
 */
export class LlmJson {
  private client?: Anthropic;
  private claudePausedUntil = 0;

  private readonly claude: Provider;
  private readonly cerebras: Provider;
  private readonly fetchImpl: typeof fetch;

  constructor(claude: Provider, cerebras: Provider, fetchImpl: typeof fetch = fetch, client?: Anthropic) {
    this.claude = claude;
    this.cerebras = cerebras;
    this.fetchImpl = fetchImpl;
    this.client = client;
  }

  get enabled() {
    return configured(this.claude) || configured(this.cerebras);
  }

  /** Returns the model's JSON answer. Throws LlmFailure when no model could produce one. */
  async call(system: string, user: string, schema: Record<string, unknown>, maxTokens: number): Promise<any> {
    if (configured(this.claude) && Date.now() >= this.claudePausedUntil) {
      try {
        return await this.callClaude(system, user, schema, maxTokens);
      } catch (e) {
        const why = String((e as Error).message);
        const status = (e as { status?: number }).status;
        if (why.includes("credit balance") || status === 401 || status === 403 || why.includes("authentication")) {
          this.claudePausedUntil = Date.now() + PAUSE_MS;
          console.warn("Claude is unavailable (billing or auth), using the fallback for 10 minutes");
        } else {
          console.warn(`Claude call failed: ${why.slice(0, 160)}`);
        }
        if (!configured(this.cerebras)) throw e instanceof LlmFailure ? e : new LlmFailure("Claude call failed");
      }
    }
    if (!configured(this.cerebras)) throw new LlmFailure("no model available");
    return this.callCerebras(system, user, schema, maxTokens);
  }

  private async callClaude(system: string, user: string, schema: Record<string, unknown>, maxTokens: number) {
    this.client ??= new Anthropic({ apiKey: this.claude.apiKey, maxRetries: 2 });
    const res = await this.client.messages.create({
      model: this.claude.model,
      max_tokens: maxTokens,
      system,
      thinking: { type: "disabled" },
      output_config: { effort: "low", format: { type: "json_schema", schema: simplify(schema) as Record<string, unknown> } },
      messages: [{ role: "user", content: user }],
    });
    if (res.stop_reason === "refusal") throw new LlmFailure("the model declined this request");
    const block = res.content.find((b) => b.type === "text");
    return parse(block && block.type === "text" ? block.text : "");
  }

  private async callCerebras(system: string, user: string, schema: Record<string, unknown>, maxTokens: number) {
    const body = {
      model: this.cerebras.model,
      temperature: 0,
      max_completion_tokens: Math.max(maxTokens, 1500),
      reasoning_effort: "low",
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      response_format: { type: "json_schema", json_schema: { name: "answer", strict: true, schema } },
    };
    const raw = await postJson("cerebras", `${this.cerebras.baseUrl}/chat/completions`, { authorization: `Bearer ${this.cerebras.apiKey}` }, body, this.fetchImpl);
    return parse(raw.choices?.[0]?.message?.content ?? "");
  }
}
