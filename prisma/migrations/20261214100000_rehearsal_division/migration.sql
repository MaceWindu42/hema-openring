-- The rehearsal division: the Next step guide can make one hidden division
-- with a made-up match on every ring, so each ring station can score a
-- match before the day. Two columns are added: no division and nobody
-- saved by an earlier version is part of a rehearsal. No table is rebuilt
-- and no row is touched.

-- AlterTable
ALTER TABLE "Event" ADD COLUMN "rehearsal" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Person" ADD COLUMN "rehearsal" BOOLEAN NOT NULL DEFAULT false;
