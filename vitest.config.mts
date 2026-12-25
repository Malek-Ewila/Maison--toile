import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * Unit suite: no database connection and no dotenv loading. Integration tests
 * use vitest.integration.config.mts, which validates TEST_DATABASE_URL before
 * importing `@/db`.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    exclude: ["tests/**/*.integration.test.ts"],
    setupFiles: ["./tests/setup-unit-env.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
