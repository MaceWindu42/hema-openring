import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Build a self-contained server folder, which keeps the Docker image small.
  output: "standalone",
  // Every page here shows live data from the data file, so nothing is
  // prerendered or cached. Cache Components stays off for that reason.
  poweredByHeader: false,
  // The installer's build output (disk images of up to 1 GB each) is never
  // part of the app: without this, a local build reads every one of them
  // while tracing and can run out of memory.
  outputFileTracingExcludes: { "*": ["installer/out/**"] },
  // AGENTS.md is kept by hand, so Next.js must not rewrite it.
  agentRules: false,
  // Ring devices open the development server by its network address.
  allowedDevOrigins: ["*.local", "*.lan"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
