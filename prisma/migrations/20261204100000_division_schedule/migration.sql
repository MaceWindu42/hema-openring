-- The tentative schedule: for each division, the rings it uses, its
-- bracket's (or final pool's) own planned start, and about how many people
-- the organiser expects before entries close. Three columns are added with
-- defaults that mean "not set": every ring of its day, straight after the
-- pools, and go by who is entered. No table is rebuilt and no row is
-- touched.

-- AlterTable
ALTER TABLE "Event" ADD COLUMN "scheduleRings" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Event" ADD COLUMN "bracketStartTime" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Event" ADD COLUMN "expectedEntrants" INTEGER;
