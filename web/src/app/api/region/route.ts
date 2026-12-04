// The country this visit comes from, when it is one we cover. Vercel works it out from the connection and adds the header; elsewhere there is none.
import { connection } from "next/server";
import { REGIONS } from "@/lib/types";

export async function GET(request: Request) {
  await connection(); // the answer depends on who is asking
  const country = request.headers.get("x-vercel-ip-country");
  return Response.json({ region: REGIONS.find((r) => r.code === country)?.code ?? null }, { headers: { "cache-control": "private, no-store" } });
}
