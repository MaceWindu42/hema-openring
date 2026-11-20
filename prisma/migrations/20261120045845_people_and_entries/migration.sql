/*
  Warnings:

  - You are about to drop the `Fighter` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the column `fighterId` on the `Entry` table. All the data in the column will be lost.
  - You are about to drop the column `fighterId` on the `Penalty` table. All the data in the column will be lost.
  - Added the required column `personId` to the `Entry` table without a default value. This is not possible if the table is not empty.
  - Added the required column `personId` to the `Penalty` table without a default value. This is not possible if the table is not empty.

*/
-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "Fighter";
PRAGMA foreign_keys=on;

-- CreateTable
CREATE TABLE "Person" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tournamentId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "club" TEXT NOT NULL DEFAULT '',
    "hemaRatingsId" TEXT,
    "ratingsConsent" BOOLEAN,
    "noPhotos" BOOLEAN NOT NULL DEFAULT false,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Person_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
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
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Entry_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Entry_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Entry" ("eventId", "id") SELECT "eventId", "id" FROM "Entry";
DROP TABLE "Entry";
ALTER TABLE "new_Entry" RENAME TO "Entry";
CREATE INDEX "Entry_personId_idx" ON "Entry"("personId");
CREATE UNIQUE INDEX "Entry_eventId_personId_key" ON "Entry"("eventId", "personId");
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
    "redScore" INTEGER,
    "blueScore" INTEGER,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Match_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Match_ringId_fkey" FOREIGN KEY ("ringId") REFERENCES "Ring" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Match_ruleSetId_fkey" FOREIGN KEY ("ruleSetId") REFERENCES "RuleSet" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Match_redFighterId_fkey" FOREIGN KEY ("redFighterId") REFERENCES "Person" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Match_blueFighterId_fkey" FOREIGN KEY ("blueFighterId") REFERENCES "Person" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Match" ("blueFighterId", "blueScore", "createdAt", "endReason", "eventId", "finishedAt", "id", "isDemo", "position", "redFighterId", "redScore", "ringId", "ruleSetId", "startedAt", "status", "winner") SELECT "blueFighterId", "blueScore", "createdAt", "endReason", "eventId", "finishedAt", "id", "isDemo", "position", "redFighterId", "redScore", "ringId", "ruleSetId", "startedAt", "status", "winner" FROM "Match";
DROP TABLE "Match";
ALTER TABLE "new_Match" RENAME TO "Match";
CREATE INDEX "Match_ringId_status_position_idx" ON "Match"("ringId", "status", "position");
CREATE INDEX "Match_redFighterId_status_idx" ON "Match"("redFighterId", "status");
CREATE INDEX "Match_blueFighterId_status_idx" ON "Match"("blueFighterId", "status");
CREATE TABLE "new_Penalty" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "exchangeId" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "typeId" TEXT NOT NULL,
    "step" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "points" INTEGER NOT NULL,
    "reason" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Penalty_exchangeId_fkey" FOREIGN KEY ("exchangeId") REFERENCES "Exchange" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Penalty_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Penalty_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Penalty" ("createdAt", "exchangeId", "id", "label", "matchId", "points", "reason", "step", "typeId") SELECT "createdAt", "exchangeId", "id", "label", "matchId", "points", "reason", "step", "typeId" FROM "Penalty";
DROP TABLE "Penalty";
ALTER TABLE "new_Penalty" RENAME TO "Penalty";
CREATE UNIQUE INDEX "Penalty_exchangeId_key" ON "Penalty"("exchangeId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
