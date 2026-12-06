-- Ring stations and their settings, changed from the organiser desk: one
-- new table. No table is rebuilt and no row is touched.

-- CreateTable
CREATE TABLE "Station" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "keyHash" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "address" TEXT NOT NULL DEFAULT '',
    "version" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT '',
    "firstSeenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "wanted" TEXT NOT NULL DEFAULT '',
    "wantedRev" INTEGER NOT NULL DEFAULT 0,
    "wantedAt" DATETIME,
    "wantedBy" TEXT NOT NULL DEFAULT '',
    "gotRev" INTEGER NOT NULL DEFAULT 0,
    "result" TEXT NOT NULL DEFAULT '',
    "codeEpoch" INTEGER NOT NULL DEFAULT 0,
    "codeHash" TEXT NOT NULL DEFAULT ''
);
