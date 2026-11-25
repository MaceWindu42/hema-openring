-- Gear checked again at the ring: a division setting, who checked a
-- person's gear and where, a hold while a person is sent back to the gear
-- table, and the record of every gear check. Columns are only added, with
-- defaults that keep an older data file working exactly as before: every
-- division checks gear at the door only ("none"), nobody is held, and the
-- new table starts empty. No table is rebuilt and no row is touched.

-- AlterTable
ALTER TABLE "Event" ADD COLUMN "gearAtRing" TEXT NOT NULL DEFAULT 'none';
ALTER TABLE "Event" ADD COLUMN "gearEveryMatch" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Entry" ADD COLUMN "gearCheckedBy" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Entry" ADD COLUMN "gearCheckedWhere" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Entry" ADD COLUMN "gearHeld" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Entry" ADD COLUMN "gearRingPassedAt" DATETIME;

-- CreateTable
CREATE TABLE "GearCheck" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "entryId" TEXT NOT NULL,
    "matchId" TEXT,
    "result" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "place" TEXT NOT NULL DEFAULT '',
    "by" TEXT NOT NULL DEFAULT '',
    "at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GearCheck_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "Entry" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "GearCheck_entryId_idx" ON "GearCheck"("entryId");
