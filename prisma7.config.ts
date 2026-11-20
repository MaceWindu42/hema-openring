// Settings for the Prisma command line tool, which is only used while
// developing (to generate the client and to write new migration files).
//
// The database named here is a throwaway file the tool uses to work out what
// changed. The real data file is created and upgraded by the app itself when
// it starts: see src/lib/server/migrate.ts.
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: "file:./prisma/.scratch/migrate.db",
  },
});
