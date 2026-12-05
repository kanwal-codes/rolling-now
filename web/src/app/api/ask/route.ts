// Streams the conversational guide from the api to the browser. The api's address stays on the server; anything it cannot serve is passed on as a plain status so the page can fall back.
import { apiBase, sessionToken, visitorHeaders } from "@/lib/session";

export async function POST(req: Request) {
  const base = apiBase();
  if (!base) return Response.json({ message: "Chat is not available." }, { status: 503 });
  const body = await req.text();
  const token = await sessionToken(); // signed in: the api then knows who is asking and uses their saved library and taste
  const send = (auth: string | null) =>
    fetch(`${base}/api/chat/stream`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "text/event-stream", "x-forwarded-for": req.headers.get("x-forwarded-for") ?? "", ...visitorHeaders(req.headers), ...(auth ? { authorization: `Bearer ${auth}` } : {}) },
      body,
      cache: "no-store",
      signal: req.signal,
    });
  let upstream: Response;
  try {
    upstream = await send(token);
    if (upstream.status === 401 && token) upstream = await send(null); // an expired login must not break chat: carry on as a visitor
  } catch {
    return Response.json({ message: "Chat is not available." }, { status: 503 });
  }
  if (!upstream.ok || !upstream.body) {
    return new Response(await upstream.text(), { status: upstream.status, headers: { "content-type": "application/json" } });
  }
  return new Response(upstream.body, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store, no-transform", "x-accel-buffering": "no" } });
}
