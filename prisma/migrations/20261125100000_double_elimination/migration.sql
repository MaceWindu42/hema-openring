-- Double elimination: a bracket type per division, the organiser's bracket
-- reset switch, the size of a bracket once made, and the part of the bracket
-- each match belongs to. Columns are only added, with defaults that keep an
-- older data file working exactly as before: every division keeps a single
-- elimination bracket, and every bracket match stays in it. No table is
-- rebuilt and no row is touched.

-- AlterTable
ALTER TABLE "Event" ADD COLUMN "bracketType" TEXT NOT NULL DEFAULT 'single';
ALTER TABLE "Event" ADD COLUMN "bracketReset" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Event" ADD COLUMN "bracketSize" INTEGER;

-- AlterTable
ALTER TABLE "Match" ADD COLUMN "bracketPart" TEXT NOT NULL DEFAULT '';
