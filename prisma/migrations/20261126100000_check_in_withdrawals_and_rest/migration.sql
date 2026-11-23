-- Check-in and gear checks, withdrawals with a reason, the day planner's
-- settings, and rest time between a person's fights. Columns are only
-- added, with defaults that keep an older data file working exactly as
-- before: everyone already on the list counts as checked in with their gear
-- passed, so an event under way is not held up; rest time is off (0); and
-- no match is changed. No table is rebuilt and no row is touched.

-- AlterTable
ALTER TABLE "Tournament" ADD COLUMN "restSeconds" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Event" ADD COLUMN "drawNeedsCheckIn" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Event" ADD COLUMN "gearChecklist" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Event" ADD COLUMN "matchMinutes" INTEGER NOT NULL DEFAULT 4;

-- AlterTable
ALTER TABLE "Person" ADD COLUMN "checkedIn" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Person" ADD COLUMN "checkedInAt" DATETIME;

-- AlterTable
ALTER TABLE "Entry" ADD COLUMN "gearStatus" TEXT NOT NULL DEFAULT 'passed';
ALTER TABLE "Entry" ADD COLUMN "gearNote" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Entry" ADD COLUMN "gearCheckedAt" DATETIME;
ALTER TABLE "Entry" ADD COLUMN "withdrawReason" TEXT;
ALTER TABLE "Entry" ADD COLUMN "withdrawNote" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Entry" ADD COLUMN "withdrawnAt" DATETIME;
ALTER TABLE "Entry" ADD COLUMN "withdrawPools" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Entry" ADD COLUMN "withdrawChanges" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "Match" ADD COLUMN "restWaived" BOOLEAN NOT NULL DEFAULT false;
