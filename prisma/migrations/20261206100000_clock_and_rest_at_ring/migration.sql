-- How the event writes clock times (12-hour with am and pm, or 24-hour),
-- and a match started at the ring before a fighter's rest was over. Three
-- columns are added: an event from an earlier version gets the 12-hour
-- clock, and no match was started early. No table is rebuilt and no row
-- is touched.

-- AlterTable
ALTER TABLE "Tournament" ADD COLUMN "hour24" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Match" ADD COLUMN "restWaivedRing" INTEGER;
ALTER TABLE "Match" ADD COLUMN "restWaivedAt" DATETIME;
