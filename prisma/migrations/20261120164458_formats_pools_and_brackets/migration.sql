-- CreateTable
CREATE TABLE "Pool" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "ringNumber" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Pool_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Entry" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "tier" TEXT,
    "status" TEXT NOT NULL DEFAULT 'entered',
    "seed" INTEGER,
    "poolId" TEXT,
    "poolPosition" INTEGER,
    "lots" INTEGER,
    "bracketSeed" INTEGER,
    "bracketSlot" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Entry_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Entry_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Entry_poolId_fkey" FOREIGN KEY ("poolId") REFERENCES "Pool" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Entry" ("createdAt", "eventId", "id", "personId", "status", "tier") SELECT "createdAt", "eventId", "id", "personId", "status", "tier" FROM "Entry";
DROP TABLE "Entry";
ALTER TABLE "new_Entry" RENAME TO "Entry";
CREATE INDEX "Entry_personId_idx" ON "Entry"("personId");
CREATE INDEX "Entry_poolId_idx" ON "Entry"("poolId");
CREATE UNIQUE INDEX "Entry_eventId_personId_key" ON "Entry"("eventId", "personId");
CREATE TABLE "new_Event" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tournamentId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'match',
    "name" TEXT NOT NULL,
    "ruleSetId" TEXT NOT NULL,
    "recordingLevel" TEXT NOT NULL DEFAULT 'priority',
    "format" TEXT NOT NULL DEFAULT 'poolsThenElimination',
    "bronzeMatch" BOOLEAN NOT NULL DEFAULT true,
    "advanceMode" TEXT NOT NULL DEFAULT 'overall',
    "advanceCount" INTEGER NOT NULL DEFAULT 8,
    "drawSeed" INTEGER,
    "bracketRing" INTEGER,
    "advancedAt" DATETIME,
    "advanceNotes" TEXT,
    "finalAt" DATETIME,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Event_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Event_ruleSetId_fkey" FOREIGN KEY ("ruleSetId") REFERENCES "RuleSet" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Event" ("createdAt", "id", "isDemo", "kind", "name", "recordingLevel", "ruleSetId", "tournamentId") SELECT "createdAt", "id", "isDemo", "kind", "name", "recordingLevel", "ruleSetId", "tournamentId" FROM "Event";
DROP TABLE "Event";
ALTER TABLE "new_Event" RENAME TO "Event";
CREATE UNIQUE INDEX "Event_tournamentId_name_key" ON "Event"("tournamentId", "name");
CREATE TABLE "new_Match" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventId" TEXT NOT NULL,
    "ringId" TEXT NOT NULL,
    "ruleSetId" TEXT NOT NULL,
    "redFighterId" TEXT NOT NULL,
    "blueFighterId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "startedAt" DATETIME,
    "finishedAt" DATETIME,
    "winner" TEXT,
    "endReason" TEXT,
    "endSide" TEXT,
    "endNote" TEXT,
    "redScore" INTEGER,
    "blueScore" INTEGER,
    "stage" TEXT,
    "poolId" TEXT,
    "round" INTEGER,
    "slot" INTEGER,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Match_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Match_poolId_fkey" FOREIGN KEY ("poolId") REFERENCES "Pool" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Match_ringId_fkey" FOREIGN KEY ("ringId") REFERENCES "Ring" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Match_ruleSetId_fkey" FOREIGN KEY ("ruleSetId") REFERENCES "RuleSet" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Match_redFighterId_fkey" FOREIGN KEY ("redFighterId") REFERENCES "Person" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Match_blueFighterId_fkey" FOREIGN KEY ("blueFighterId") REFERENCES "Person" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Match" ("blueFighterId", "blueScore", "createdAt", "endNote", "endReason", "endSide", "eventId", "finishedAt", "id", "isDemo", "position", "redFighterId", "redScore", "ringId", "ruleSetId", "startedAt", "status", "winner") SELECT "blueFighterId", "blueScore", "createdAt", "endNote", "endReason", "endSide", "eventId", "finishedAt", "id", "isDemo", "position", "redFighterId", "redScore", "ringId", "ruleSetId", "startedAt", "status", "winner" FROM "Match";
DROP TABLE "Match";
ALTER TABLE "new_Match" RENAME TO "Match";
CREATE INDEX "Match_ringId_status_position_idx" ON "Match"("ringId", "status", "position");
CREATE INDEX "Match_eventId_stage_idx" ON "Match"("eventId", "stage");
CREATE INDEX "Match_redFighterId_status_idx" ON "Match"("redFighterId", "status");
CREATE INDEX "Match_blueFighterId_status_idx" ON "Match"("blueFighterId", "status");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "Pool_eventId_number_key" ON "Pool"("eventId", "number");
