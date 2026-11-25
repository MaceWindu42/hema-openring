-- The event's time zone, so clock times and "today" are worked out in the
-- hall's time and not the server's. One column is added with an empty
-- default, which means "use the server's own zone", exactly as before. No
-- table is rebuilt and no row is touched.

-- AlterTable
ALTER TABLE "Tournament" ADD COLUMN "timeZone" TEXT NOT NULL DEFAULT '';
