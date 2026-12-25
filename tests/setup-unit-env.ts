/**
 * Unit tests are pure and do not connect to MySQL. Provide test-only app env
 * defaults so modules that import `@/lib/env` do not need `.env` (and never
 * read the primary Railway DATABASE_URL). Integration tests use
 * `tests/setup-integration-env.ts`, which requires TEST_DATABASE_URL.
 */
const unitDefaults: Record<string, string> = {
  NODE_ENV: "test",
  DATABASE_URL: "mysql://unit_test:unit_test@127.0.0.1:1/unit_test_placeholder",
  BETTER_AUTH_SECRET: "maison-etoile-unit-test-only-secret-not-for-production",
  BETTER_AUTH_URL: "http://localhost:3000",
  NEXT_PUBLIC_APP_URL: "http://localhost:3000",
  NEXT_PUBLIC_STAFF_URL: "http://staff.localhost:3000",
  STAFF_HOST: "staff.localhost",
};

for (const [key, value] of Object.entries(unitDefaults)) {
  if (!process.env[key]?.trim()) {
    process.env[key] = value;
  }
}
