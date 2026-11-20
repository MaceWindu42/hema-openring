// The public picture of the whole event, for the overview screens and the
// live page. Read-only and open to anyone on the network: there is nothing
// here that changes a score, and nothing private (see public-state.ts).
//
// It is built to be asked for often by many phones at once:
//   - the picture is read from the data file at most once a second and
//     shared between everyone who asks in that time;
//   - a screen says which picture it already has (If-None-Match), and when
//     nothing has changed it gets a short "nothing new" answer with no body;
//   - every answer carries the server's time in a header, so a screen can
//     keep a running match clock right without the picture changing.
import { getDb } from "@/lib/server/db";
import { fail, route } from "@/lib/server/http";
import { publicBody } from "@/lib/server/public-state";

export const dynamic = "force-dynamic";

export const GET = route(async (request) => {
  const answer = await publicBody(await getDb());
  if (!answer) return fail(409, "The event has not been set up yet.");
  const headers = {
    ETag: answer.etag,
    // A browser may keep the answer, but must check it is still current.
    "Cache-Control": "no-cache",
    "X-Server-Time": String(Date.now()),
  };
  if (request.headers.get("if-none-match") === answer.etag) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(answer.body, {
    status: 200,
    headers: { ...headers, "Content-Type": "application/json; charset=utf-8" },
  });
});
