// Who among the people you follow is watching something now. A route and not a server action, because the page asks again about once a minute and
// server actions wait for one another.
import { connection } from "next/server";
import { userApi } from "@/lib/user-api";

export async function GET() {
  await connection(); // answers depend on who is asking, and on when
  const res = await userApi("GET", "/api/me/friends/now");
  return Response.json(res.ok ? res.data : { message: res.message }, { status: res.ok ? 200 : res.status, headers: { "cache-control": "private, no-store" } });
}
