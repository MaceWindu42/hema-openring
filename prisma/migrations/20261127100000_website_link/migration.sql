-- The link to a club website: the website's id on a division and on a
-- person, the link's settings, and the objects sent to the website with
-- their sequence numbers. Columns are only added, all of them empty, and two
-- new tables start empty, so an older data file works exactly as before:
-- no division is linked, nobody came from a website, and the link is off.
-- No table is rebuilt and no row is touched.

-- AlterTable
ALTER TABLE "Event" ADD COLUMN "websiteDivisionId" TEXT;

-- AlterTable
ALTER TABLE "Person" ADD COLUMN "websiteCheckedIn" BOOLEAN;
ALTER TABLE "Person" ADD COLUMN "websiteEntrantId" TEXT;

-- CreateTable
CREATE TABLE "WebsiteLink" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'main',
    "baseUrl" TEXT NOT NULL DEFAULT '',
    "accessCode" TEXT NOT NULL DEFAULT '',
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "sendSeconds" INTEGER NOT NULL DEFAULT 15,
    "tournamentEtag" TEXT,
    "tournamentBody" TEXT,
    "entrantsEtag" TEXT,
    "entrantsBody" TEXT,
    "entrantsReadAt" DATETIME,
    "entrantsSavedHash" TEXT,
    "websiteName" TEXT,
    "lastSendAt" DATETIME,
    "lastTryAt" DATETIME,
    "lastError" TEXT,
    "lastErrorAt" DATETIME,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "retryAt" DATETIME,
    "stoppedReason" TEXT,
    "needsCatchUp" BOOLEAN NOT NULL DEFAULT true,
    "rejected" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "LinkObject" (
    "kind" TEXT NOT NULL,
    "objectId" TEXT NOT NULL,
    "divisionId" TEXT,
    "seq" INTEGER NOT NULL DEFAULT 0,
    "hash" TEXT NOT NULL DEFAULT '',
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "data" TEXT NOT NULL DEFAULT '',
    "sentSeq" INTEGER NOT NULL DEFAULT 0,
    "rejectedSeq" INTEGER NOT NULL DEFAULT 0,
    "rejectedWhy" TEXT,
    "changedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("kind", "objectId")
);

