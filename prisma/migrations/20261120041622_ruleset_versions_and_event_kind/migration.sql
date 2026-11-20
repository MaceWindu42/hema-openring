/*
  Warnings:

  - Added the required column `key` to the `RuleSet` table without a default value. This is not possible if the table is not empty.
  - Added the required column `version` to the `RuleSet` table without a default value. This is not possible if the table is not empty.

*/
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Event" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tournamentId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'match',
    "name" TEXT NOT NULL,
    "ruleSetId" TEXT NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Event_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Event_ruleSetId_fkey" FOREIGN KEY ("ruleSetId") REFERENCES "RuleSet" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Event" ("createdAt", "id", "isDemo", "name", "ruleSetId", "tournamentId") SELECT "createdAt", "id", "isDemo", "name", "ruleSetId", "tournamentId" FROM "Event";
DROP TABLE "Event";
ALTER TABLE "new_Event" RENAME TO "Event";
CREATE UNIQUE INDEX "Event_tournamentId_name_key" ON "Event"("tournamentId", "name");
CREATE TABLE "new_RuleSet" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "key" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "formatVersion" INTEGER NOT NULL,
    "config" TEXT NOT NULL,
    "builtIn" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "new_RuleSet" ("builtIn", "config", "createdAt", "formatVersion", "id", "name") SELECT "builtIn", "config", "createdAt", "formatVersion", "id", "name" FROM "RuleSet";
DROP TABLE "RuleSet";
ALTER TABLE "new_RuleSet" RENAME TO "RuleSet";
CREATE UNIQUE INDEX "RuleSet_key_version_key" ON "RuleSet"("key", "version");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
