import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.integration.test.ts"],
    // Validates TEST_DATABASE_URL and overrides DATABASE_URL before any test
    // module imports `@/db`. Refuses to start if the test URL is missing/unsafe.
    setupFiles: ["./tests/setup-integration-env.ts"],
    // Integration tests exercise real MySQL locks and a global lazy expiry
    // sweeper. Sequential files prevent one test's clock from interfering with
    // another file's holds.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
