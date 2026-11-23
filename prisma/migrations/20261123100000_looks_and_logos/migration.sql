-- Corner names and colours, and logos, for the event and each division.
-- Every existing event keeps the red and blue it always had, and no logo.
-- Columns are only added, so no table is rebuilt and no row is touched.

-- AlterTable
ALTER TABLE "Tournament" ADD COLUMN "redName" TEXT NOT NULL DEFAULT 'Red';
ALTER TABLE "Tournament" ADD COLUMN "redColour" TEXT NOT NULL DEFAULT '#c8102e';
ALTER TABLE "Tournament" ADD COLUMN "blueName" TEXT NOT NULL DEFAULT 'Blue';
ALTER TABLE "Tournament" ADD COLUMN "blueColour" TEXT NOT NULL DEFAULT '#1d5fd6';
ALTER TABLE "Tournament" ADD COLUMN "logoId" TEXT;

-- AlterTable
ALTER TABLE "Event" ADD COLUMN "blueColour" TEXT;
ALTER TABLE "Event" ADD COLUMN "blueName" TEXT;
ALTER TABLE "Event" ADD COLUMN "logoId" TEXT;
ALTER TABLE "Event" ADD COLUMN "redColour" TEXT;
ALTER TABLE "Event" ADD COLUMN "redName" TEXT;

-- CreateTable
CREATE TABLE "Logo" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "mime" TEXT NOT NULL,
    "data" BLOB NOT NULL,
    "fileName" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "Look" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "redName" TEXT NOT NULL,
    "redColour" TEXT NOT NULL,
    "blueName" TEXT NOT NULL,
    "blueColour" TEXT NOT NULL,
    "logoId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "Look_name_key" ON "Look"("name");
