// A logo, for every screen. It needs no sign-in: logos are shown on the
// public screens. The address is made from the picture's own bytes, so a
// screen may keep its copy for good.
import { getDb } from "@/lib/server/db";
import { fail, route } from "@/lib/server/http";
import { readLogo } from "@/lib/server/looks";

export const GET = route(async (_request, context: { params: Promise<{ id: string }> }) => {
  const { id } = await context.params;
  const logo = await readLogo(await getDb(), id);
  if (!logo) return fail(404, "There is no such logo.");
  return new Response(new Uint8Array(logo.data), {
    headers: {
      "Content-Type": logo.mime,
      "Content-Length": String(logo.data.length),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      // Even opened on its own, an SVG logo may run nothing and load nothing.
      "Content-Security-Policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox",
    },
  });
});
