import { configured, type Provider } from "../config.ts";
import { postJson } from "../llm.ts";

export const DIMENSIONS = 1536;

/** OpenAI embeddings (text-embedding-3-small, 1536 dimensions). */
export class EmbeddingClient {
  private readonly provider: Provider;
  private readonly fetchImpl: typeof fetch;

  constructor(provider: Provider, fetchImpl: typeof fetch = fetch) {
    this.provider = provider;
    this.fetchImpl = fetchImpl;
  }

  get enabled() {
    return configured(this.provider);
  }

  /** One vector per input, in order. Inputs are batched by the caller (OpenAI allows up to 2048 per request). */
  async embed(inputs: string[]): Promise<number[][]> {
    if (!inputs.length) return [];
    const res = await postJson("embeddings", `${this.provider.baseUrl || "https://api.openai.com/v1"}/embeddings`, { authorization: `Bearer ${this.provider.apiKey}` }, { model: this.provider.model, input: inputs }, this.fetchImpl);
    return inputs.map((_, i) => {
      const v: number[] = res.data?.[i]?.embedding ?? [];
      if (v.length !== DIMENSIONS) throw new Error(`expected ${DIMENSIONS} dimensions, got ${v.length}`);
      return v;
    });
  }
}
