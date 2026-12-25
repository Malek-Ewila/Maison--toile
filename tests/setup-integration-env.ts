import { beforeAll } from "vitest";
import {
  describeTestDatabaseTarget,
  prepareIsolatedTestDatabaseEnvironment,
  verifyActiveTestDatabaseConnection,
} from "../scripts/test-db/config";

/**
 * Runs before any integration test module (and therefore before `@/db` is
 * imported). Requires TEST_DATABASE_URL and points the test process at the
 * approved isolated test database; never falls back to DATABASE_URL.
 */
const target = prepareIsolatedTestDatabaseEnvironment();
console.log(`[test-db] ${describeTestDatabaseTarget(target)}`);

beforeAll(async () => {
  // Independently confirm with read-only SQL that the app's actual MySQL
  // connection lands on the approved test database, user and (for Railway)
  // verified TLS before any test or fixture can write.
  const { pool } = await import("@/db");
  await verifyActiveTestDatabaseConnection(pool);
});
