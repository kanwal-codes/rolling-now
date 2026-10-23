/** What the model calls share: schema clean-up for Anthropic, a retrying fetch, and the error for "no model gave an answer". */

export class LlmFailure extends Error {}

const UNSUPPORTED = new Set(["maxItems", "minItems", "minimum", "maximum"]);

/** Anthropic structured output rejects size and range keywords; the validators enforce them after the fact. */
export function simplify(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(simplify);
  if (schema && typeof schema === "object") {
    return Object.fromEntries(Object.entries(schema).filter(([k]) => !UNSUPPORTED.has(k)).map(([k, v]) => [k, simplify(v)]));
  }
  return schema;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ATTEMPTS = 5;

/** A failed request, with the status and the body the service sent. */
export class HttpFailure extends Error {
  status: number;
  constructor(status: number, body: string) {
    super(`${status} ${body.slice(0, 200)}`);
    this.status = status;
  }
}

/** POSTs JSON and returns the parsed answer. Retries 429 and 5xx with exponential backoff (honouring Retry-After); anything else fails straight away. */
export async function postJson<T = any>(what: string, url: string, headers: Record<string, string>, body: unknown, fetchImpl: typeof fetch = fetch): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const res = await fetchImpl(url, { method: "POST", headers: { "content-type": "application/json", "user-agent": "rolling-now/1.0", ...headers }, body: JSON.stringify(body) });
    if (res.ok) return (await res.json()) as T;
    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable || attempt === ATTEMPTS) throw new HttpFailure(res.status, await res.text());
    const header = res.headers.get("retry-after");
    const wait = res.status === 429 && header && /^\d+$/.test(header) ? Number(header) * 1000 : 1000 * 2 ** (attempt - 1);
    if (res.status === 429) console.warn(`${what} rate limited, waiting ${wait} ms`);
    await sleep(wait);
  }
}
