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
//     keep a running match clock right without the picture changing;
//   - and how long to wait before asking again (X-Poll-Ms), longer while
//     the server's storage is slow. The overview asks with ?for=overview,
//     the live page with ?for=live.
//
// Before the event is set up the answer is a plain {"notSetUp": true}: a
// normal state the screens show, not a fault, so the browser does not log
// an error for it.
import { getDb } from "@/lib/server/db";
import { ok, route } from "@/lib/server/http";
import { noteHost } from "@/lib/server/plain-address";
import { publicBody } from "@/lib/server/public-state";
import { pollHeaders } from "@/lib/server/storage-health";

export const dynamic = "force-dynamic";

export const GET = route(async (request) => {
  // A phone or a TV that reached the server by its number tells it its
  // number, for the poster (see plain-address.ts).
  noteHost(request.headers.get("host"));
  const answer = await publicBody(await getDb());
  const poll = pollHeaders(new URL(request.url).searchParams.get("for") === "live" ? "live" : "overview");
  if (!answer) return ok({ notSetUp: true, message: "The event has not been set up yet." }, { headers: { ...poll, "Cache-Control": "no-store" } });
  const headers = {
    ...poll,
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
