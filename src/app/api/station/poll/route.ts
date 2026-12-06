// A ring station's own program asks for its settings every few seconds,
// and says how it is. Not for browsers: the station proves who it is with
// the key it made the first time it asked. See src/lib/server/stations.ts.
import { z } from "zod";
import { getDb } from "@/lib/server/db";
import { assertSameOrigin, clientAddress, ok, readJson, route } from "@/lib/server/http";
import { stationPoll } from "@/lib/server/stations";

const short = (max: number) => z.string().max(max);

const schema = z.object({
  id: short(32),
  key: short(64),
  name: short(63),
  version: short(40),
  status: z
    .object({
      addresses: z.array(z.object({ address: short(64), how: short(80) })).max(8).optional(),
      wifi: short(64).optional(),
      server: short(200).optional(),
      screens: z.array(short(32)).max(8).optional(),
      touchscreen: short(32).optional(),
      tvScreen: short(32).optional(),
      touchDevices: z.array(short(80)).max(8).optional(),
      settings: z.record(z.string().max(40), short(64)).optional(),
    })
    .optional(),
  got: z.number().int().min(0).optional(),
  result: z.object({ rev: short(40), ok: z.boolean(), text: short(300) }).optional(),
  // How the station's update is going, what it can be asked to do from the
  // desk, and how many seconds it has been running.
  update: z.object({ state: short(20), version: short(40).optional(), text: short(300).optional() }).optional(),
  can: z.array(short(20)).max(8).optional(),
  up: z.number().min(0).max(1e10).optional(),
});

export const POST = route(async (request) => {
  assertSameOrigin(request);
  const input = await readJson(request, schema);
  const db = await getDb();
  return ok(await stationPoll(db, input, clientAddress(request)));
});
