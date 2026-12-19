import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Cache Components (`cacheComponents` / `partialPrefetching`) is intentionally
  // left off for Day 1: every staff route reads the session cookie and must
  // render per request. It can be adopted deliberately when the catalogue is
  // ready for partial prerendering.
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
