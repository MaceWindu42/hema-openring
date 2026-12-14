// Checks the entries a scorekeeper device sends before the server stores them.
import { z } from "zod";

const side = z.enum(["red", "blue"]);
const ref = z.string().min(1).max(40);

const base = {
  // Made up by the device. Long enough that two devices never pick the same.
  id: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
  matchId: z.string().min(1).max(64),
  clockMs: z
    .number()
    .int()
    .min(0)
    .max(24 * 60 * 60 * 1000),
  createdAt: z.number().finite(),
};

// What was recorded about a hit: points only, a category, or a target.
const recorded = {
  points: z.number().int().min(0).max(99).optional(),
  categoryId: ref.optional(),
  targetId: ref.optional(),
};
const higher = z.enum(["red", "blue", "equal"]).optional();

export const wireEntrySchema = z.discriminatedUnion("kind", [
  z.strictObject({
    ...base,
    ...recorded,
    kind: z.literal("hit"),
    side,
    modifiers: z.array(ref).max(8).optional(),
    afterblow: z.strictObject({ ...recorded, higher }).nullable().optional(),
  }),
  z.strictObject({
    ...base,
    kind: z.literal("double"),
    red: z.strictObject(recorded).optional(),
    blue: z.strictObject(recorded).optional(),
    higher,
  }),
  z.strictObject({ ...base, kind: z.literal("no_exchange") }),
  z.strictObject({ ...base, kind: z.literal("ring_out"), side }),
  z.strictObject({
    ...base,
    kind: z.literal("penalty"),
    side,
    typeId: ref,
    step: z.number().int().min(1).max(50).optional(),
    reason: z.string().max(200).optional(),
  }),
  z.strictObject({ ...base, kind: z.literal("undo"), undoesId: base.id }),
  z.strictObject({ ...base, kind: z.literal("clock_start") }),
  z.strictObject({ ...base, kind: z.literal("clock_stop") }),
  z.strictObject({
    ...base,
    kind: z.literal("clock_set"),
    fromMs: base.clockMs,
    reason: z.string().max(200).optional(),
  }),
  z.strictObject({ ...base, kind: z.literal("hold_start") }),
  z.strictObject({ ...base, kind: z.literal("hold_end") }),
  // The final call for a fighter who is not at the ring, and taking it back.
  z.strictObject({ ...base, kind: z.literal("call_start"), side }),
  z.strictObject({ ...base, kind: z.literal("call_end") }),
  // A gear check at the ring before the match: the sticker, or the full
  // checklist, passed or not, with what failed.
  z.strictObject({
    ...base,
    kind: z.literal("gear"),
    side,
    check: z.enum(["sticker", "full"]),
    passed: z.boolean(),
    note: z.string().max(200).optional(),
  }),
  // Level at time in a match that needs a winner: sudden death begins.
  z.strictObject({ ...base, kind: z.literal("sudden_death_start") }),
  z.strictObject({
    ...base,
    kind: z.literal("result"),
    ending: z.enum(["rules", "forfeit", "couldNotContinue", "disqualified", "refereeDecision"]).optional(),
    side: side.optional(),
    winner: z.enum(["red", "blue", "draw"]).optional(),
    note: z.string().max(500).optional(),
  }),
]);

// Entries are checked one at a time after this, so that one bad entry cannot
// hold up the rest of a device's queue.
export const batchSchema = z.object({
  // The device's own time when it sent the batch.
  sentAt: z.number().finite(),
  entries: z.array(z.unknown()).max(100),
});
