-- Version 1.1 of the website link: the website's class times (who is busy
-- teaching, assisting or volunteering at a class), and whether the website
-- takes a division's schedule. Five columns are added to the link's one
-- row: a link from an earlier version has read no class times yet and has
-- not been refused a schedule. No table is rebuilt and no row is touched.

-- AlterTable
ALTER TABLE "WebsiteLink" ADD COLUMN "commitmentsEtag" TEXT;
ALTER TABLE "WebsiteLink" ADD COLUMN "commitmentsBody" TEXT;
ALTER TABLE "WebsiteLink" ADD COLUMN "commitmentsReadAt" DATETIME;
ALTER TABLE "WebsiteLink" ADD COLUMN "commitmentsMissing" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "WebsiteLink" ADD COLUMN "scheduleRefused" BOOLEAN NOT NULL DEFAULT false;
