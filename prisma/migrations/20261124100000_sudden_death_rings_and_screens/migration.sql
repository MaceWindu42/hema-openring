-- Sudden death tie-break matches, the organiser's clubmate switches, a
-- bracket over several rings, and what each overview screen shows.
-- Columns are only added, with defaults that keep an older data file
-- working exactly as before: clubmates are kept apart as they always were,
-- a bracket stays on its one ring, and every overview screen shows
-- everything. No table is rebuilt and no row is touched.

-- AlterTable
ALTER TABLE "Tournament" ADD COLUMN "scorecardSeconds" INTEGER NOT NULL DEFAULT 8;

-- AlterTable
ALTER TABLE "Event" ADD COLUMN "spreadClubs" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Event" ADD COLUMN "separatePools" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Event" ADD COLUMN "bracketRings" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "Match" ADD COLUMN "suddenDeath" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Device" ADD COLUMN "overviewView" TEXT;
