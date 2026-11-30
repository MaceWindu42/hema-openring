-- About how many people a division wants in each pool, chosen when the
-- division is set up, so the draw starts from a sensible number of pools
-- (pools of 6 mean 15 matches each; pools of 20 would mean 190). One column
-- is added with a default of 6, the usual size, for every division already
-- in the file. No table is rebuilt and no row is touched.

-- AlterTable
ALTER TABLE "Event" ADD COLUMN "poolSize" INTEGER NOT NULL DEFAULT 6;
