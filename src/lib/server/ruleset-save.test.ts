// Saving what the rule set editor sends: the server decides the key and the
// version, and never writes over a saved version.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { startDraft } from "@/lib/scoring/ruleset-edit";
import type { RuleSet } from "@/lib/scoring/ruleset-schema";
import { freshThreeRings } from "@/test/helpers";
import { closeDb, type Db } from "./db";
import { defaultRuleSetRow, exportRuleSet, importRuleSet, saveRuleSet, setDivisionRuleSet } from "./desk";
import { rulesFromConfig } from "./ring-state";

let db: Db;
let bundledId: string;
let bundled: RuleSet;

beforeEach(async () => {
  db = await freshThreeRings();
  const row = await defaultRuleSetRow(db);
  bundledId = row.id;
  bundled = rulesFromConfig(row.config);
});

afterAll(async () => {
  await closeDb();
});

const sabre = (change: Partial<RuleSet> = {}) => ({ ...startDraft(bundled, "copy", [bundled.name]), name: "Our sabre", ...change });
const stored = async (id: string) => rulesFromConfig((await db.ruleSet.findUniqueOrThrow({ where: { id } })).config);

describe("saving a copy of bundled rules", () => {
  it("gets a new key from its name and version 1, whatever the browser sent", async () => {
    const saved = await saveRuleSet(db, bundledId, { ...sabre(), id: bundled.id, version: 77 });
    expect(saved).toMatchObject({ name: "Our sabre", version: 1 });
    const rules = await stored(saved!.id);
    expect(rules.id).toBe("our-sabre");
    expect(rules.source).toMatch(/Started from/);
    expect(await stored(bundledId)).toEqual(bundled);
  });

  it("never reuses a key", async () => {
    const first = await saveRuleSet(db, bundledId, sabre({ name: "Sabre!" }));
    const second = await saveRuleSet(db, bundledId, sabre({ name: "Sabre?" }));
    expect((await stored(first!.id)).id).toBe("sabre");
    expect((await stored(second!.id)).id).toBe("sabre-2");
  });

  it("saves nothing when nothing was changed", async () => {
    const before = await db.ruleSet.count();
    expect(await saveRuleSet(db, bundledId, startDraft(bundled, "copy", [bundled.name]))).toBeNull();
    expect(await saveRuleSet(db, bundledId, bundled)).toBeNull();
    expect(await db.ruleSet.count()).toBe(before);
  });

  it("refuses a name already used, and rules that are not valid", async () => {
    await expect(saveRuleSet(db, bundledId, sabre({ name: bundled.name.toUpperCase() }))).rejects.toThrow(/already have that name/);
    await expect(saveRuleSet(db, bundledId, sabre({ end: { ...bundled.end, timeLimitSeconds: null, pointsCap: null, leadToWin: null } }))).rejects.toThrow(/cannot be saved/);
    await expect(saveRuleSet(db, "nothing", sabre())).rejects.toThrow(/no longer here/);
  });

  it("names the divisions still on the starting rules, and which have started", async () => {
    await setDivisionRuleSet(db, "demo-division", bundledId);
    await setDivisionRuleSet(db, "demo-division-2", bundledId);
    const match = await db.match.findFirstOrThrow({ where: { eventId: "demo-division" } });
    await db.match.update({ where: { id: match.id }, data: { startedAt: new Date() } });
    const saved = await saveRuleSet(db, bundledId, sabre());
    const demo = saved!.divisions.filter((item) => item.id.startsWith("demo-")).map((item) => [item.id, item.started > 0]);
    expect(demo.sort()).toEqual([
      ["demo-division", true],
      ["demo-division-2", false],
    ]);
  });
});

describe("changing your own rules", () => {
  it("keeps the key, takes the next free version and leaves the old one", async () => {
    const one = (await saveRuleSet(db, bundledId, sabre()))!;
    await setDivisionRuleSet(db, "demo-division", one.id);
    const first = await stored(one.id);
    const two = (await saveRuleSet(db, one.id, { ...first, doubles: { ...first.doubles, limit: 3 } }))!;
    expect(two.version).toBe(2);
    expect(two.divisions).toMatchObject([{ id: "demo-division" }]);
    expect((await stored(two.id)).id).toBe(first.id);
    expect(await stored(one.id)).toEqual(first);
    // Changed again from the old version: the next free number, not 2 again.
    const three = await saveRuleSet(db, one.id, { ...first, doubles: { ...first.doubles, limit: 4 } });
    expect(three!.version).toBe(3);
    expect(await saveRuleSet(db, one.id, first)).toBeNull();
  });

  it("copies an imported file that carries a bundled key, so the app can still add its own versions", async () => {
    const file = JSON.parse((await exportRuleSet(db, bundledId)).text) as RuleSet;
    await importRuleSet(db, JSON.stringify({ ...file, version: 900, name: "Imported" }));
    const row = await db.ruleSet.findFirstOrThrow({ where: { name: "Imported" } });
    const saved = await saveRuleSet(db, row.id, { ...(await stored(row.id)), name: "Our imported", doubles: { ...file.doubles, limit: 2 } });
    expect(saved!.version).toBe(1);
    expect((await stored(saved!.id)).id).toBe("our-imported");
  });
});
