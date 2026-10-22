// Streams the conversational guide from the api to the browser. The api's address stays on the server; anything it cannot serve is passed on as a plain status so the page can fall back.
export async function POST(req: Request) {
  const base = process.env.API_URL?.replace(/\/$/, "");
  if (!base) return Response.json({ message: "Chat is not available." }, { status: 503 });
  let upstream: Response;
  try {
    upstream = await fetch(`${base}/api/chat/stream`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "text/event-stream", "x-forwarded-for": req.headers.get("x-forwarded-for") ?? "" },
      body: await req.text(),
      cache: "no-store",
      signal: req.signal,
    });
  } catch {
    return Response.json({ message: "Chat is not available." }, { status: 503 });
  }
  if (!upstream.ok || !upstream.body) {
    return new Response(await upstream.text(), { status: upstream.status, headers: { "content-type": "application/json" } });
  }
  return new Response(upstream.body, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store, no-transform", "x-accel-buffering": "no" } });
}
