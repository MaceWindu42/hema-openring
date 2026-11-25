-- Events over several days: the days themselves, which day each division
-- is fought on, check-in on each day, and gear checked again each day when
-- the organiser wants it. Tables are added and columns are added with
-- defaults that keep an older data file working exactly as before: no
-- division has a day (so every one is on the first day), nothing is
-- chosen as the running day, and gear is not checked again each day. The
-- first day itself is added by the app when it starts (see
-- src/lib/server/days.ts). No table is rebuilt and no row is touched.

-- AlterTable
ALTER TABLE "Tournament" ADD COLUMN "currentDayId" TEXT;
ALTER TABLE "Tournament" ADD COLUMN "currentDayOn" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Tournament" ADD COLUMN "gearEachDay" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Event" ADD COLUMN "dayId" TEXT;
ALTER TABLE "Event" ADD COLUMN "startTime" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Event" ADD COLUMN "bracketDayId" TEXT;

-- AlterTable
ALTER TABLE "Entry" ADD COLUMN "gearDayId" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "EventDay" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tournamentId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT '',
    "rings" TEXT NOT NULL DEFAULT '',
    "hallCloses" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EventDay_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DayCheckIn" (
    "personId" TEXT NOT NULL,
    "dayId" TEXT NOT NULL,
    "at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("personId", "dayId"),
    CONSTRAINT "DayCheckIn_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "EventDay_tournamentId_date_key" ON "EventDay"("tournamentId", "date");

-- CreateIndex
CREATE INDEX "DayCheckIn_dayId_idx" ON "DayCheckIn"("dayId");
