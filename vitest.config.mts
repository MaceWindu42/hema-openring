import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // Tests that use a database each make their own data folder, so files
    // can run side by side.
    pool: "forks",
    // A test that runs a whole division against a real data file makes
    // some hundreds of writes, which can take a while on a small computer.
    testTimeout: 30_000,
  },
});
