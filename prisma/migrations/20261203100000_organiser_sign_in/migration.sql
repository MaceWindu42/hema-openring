-- More than one organiser, and signing one out everywhere. One column is
-- added with a default of 0, which is what every sign-in cookie made before
-- it counts as, so nobody already signed in is signed out by the upgrade.
-- No table is rebuilt and no row is touched.

-- AlterTable
ALTER TABLE "Staff" ADD COLUMN "signInEpoch" INTEGER NOT NULL DEFAULT 0;
