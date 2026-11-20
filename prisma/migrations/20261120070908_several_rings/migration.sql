-- CreateTable
CREATE TABLE "DeviceRing" (
    "deviceId" TEXT NOT NULL,
    "ringNumber" INTEGER NOT NULL,
    "claimedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("deviceId", "ringNumber"),
    CONSTRAINT "DeviceRing_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "Device" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Tournament" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'main',
    "name" TEXT NOT NULL,
    "eventCode" TEXT NOT NULL,
    "codeEpoch" INTEGER NOT NULL DEFAULT 1,
    "ringCount" INTEGER NOT NULL DEFAULT 1,
    "overviewPageSeconds" INTEGER NOT NULL DEFAULT 12,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_Tournament" ("codeEpoch", "createdAt", "eventCode", "id", "name", "ringCount", "updatedAt") SELECT "codeEpoch", "createdAt", "eventCode", "id", "name", "ringCount", "updatedAt" FROM "Tournament";
DROP TABLE "Tournament";
ALTER TABLE "new_Tournament" RENAME TO "Tournament";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "DeviceRing_ringNumber_idx" ON "DeviceRing"("ringNumber");

-- Carry over the ring each screen had already claimed, so a ring station
-- that was scoring before the upgrade is still scoring after it.
INSERT INTO "DeviceRing" ("deviceId", "ringNumber", "claimedAt", "lastSeenAt")
SELECT "id", "ringNumber", COALESCE("claimedAt", "createdAt"), "lastSeenAt"
FROM "Device"
WHERE "role" = 'ring' AND "ringNumber" IS NOT NULL;
