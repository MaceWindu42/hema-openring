-- The desk's "Next step" guide: what the organiser ticked or skipped, and
-- when the results and a backup were last downloaded, kept as a small JSON
-- object on the event (see src/lib/guide.ts). One column is added with an
-- empty default, which the guide reads as nothing ticked, skipped or
-- downloaded yet. No table is rebuilt and no row is touched.

-- AlterTable
ALTER TABLE "Tournament" ADD COLUMN "guideState" TEXT NOT NULL DEFAULT '';
