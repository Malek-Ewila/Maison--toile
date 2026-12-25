import path from "node:path";
import { spawn } from "node:child_process";
import { sql } from "drizzle-orm";
import {
  describeTestDatabaseTarget,
  prepareIsolatedTestDatabaseEnvironment,
  verifyActiveTestDatabaseConnection,
  type TestDatabaseTarget,
} from "./config";

/**
 * Guarded commands for the disposable test database workflow.
 *
 * Run through package scripts (`test:db:migrate`, `test:db:seed`, ...). These
 * commands never use the application DATABASE_URL and never connect unless
 * TEST_DATABASE_URL passes the isolated-test-database guard.
 */

type TestDbCommand = "check" | "verify" | "migrate" | "seed" | "seed-photos";

const COMMANDS = new Set<TestDbCommand>(["check", "verify", "migrate", "seed", "seed-photos"]);

function runTsxScript(scriptRelativePath: string, env: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((resolve, reject) => {
    const tsxCli = path.resolve(process.cwd(), "node_modules/tsx/dist/cli.mjs");
    const scriptPath = path.resolve(process.cwd(), scriptRelativePath);
    const child = spawn(process.execPath, [tsxCli, scriptPath], {
      cwd: process.cwd(),
      env,
      stdio: "inherit",
    });

    child.once("error", reject);
    child.once("exit", (code, signal) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(
        new Error(
          `${scriptRelativePath} failed${code !== null ? ` with exit code ${code}` : ""}${
            signal ? ` (${signal})` : ""
          }.`,
        ),
      );
    });
  });
}

function applyTestSeedEnvironment(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const adminPassword = env.TEST_SEED_ADMIN_PASSWORD?.trim() || "TestOnlyAdmin!2026";
  const receptionPassword = env.TEST_SEED_RECEPTION_PASSWORD?.trim() || "TestOnlyReception!2026";

  return {
    ...env,
    // Force isolated test identities; never inherit production/demo seed values.
    SEED_ADMIN_NAME: "Test Administrator",
    SEED_ADMIN_EMAIL: "admin@maisonetoile.example",
    SEED_ADMIN_PASSWORD: adminPassword,
    SEED_RECEPTION_NAME: "Test Receptionist",
    SEED_RECEPTION_EMAIL: "reception@maisonetoile.example",
    SEED_RECEPTION_PASSWORD: receptionPassword,
  };
}

async function verifyConnection(target: TestDatabaseTarget): Promise<void> {
  const [{ db, pool }, { inspectDatabase, formatRowCounts }] = await Promise.all([
    import("../../src/db"),
    import("../database-inspection"),
  ]);

  try {
    // Read-only SQL identity/TLS check before inspecting any rows.
    await verifyActiveTestDatabaseConnection(pool);

    const snapshot = await inspectDatabase(pool);
    if (snapshot.databaseName !== target.database) {
      throw new Error(
        `Connected database "${snapshot.databaseName ?? "(unknown)"}" does not match approved test database "${target.database}".`,
      );
    }

    // A simple query through the Drizzle handle confirms the app's shared
    // connection also resolves to the guarded test database.
    await db.execute(sql`SELECT 1`);

    console.log(`Verified: ${describeTestDatabaseTarget(target)}`);
    console.log(`Server: MySQL ${snapshot.serverVersion}`);
    console.log(
      `Tables: ${snapshot.tableCount}; applied migrations: ${snapshot.migrationCount ?? 0}`,
    );
    const counts = formatRowCounts(snapshot);
    console.log(`Rows: ${counts.length > 0 ? counts.join(", ") : "(empty database)"}`);
  } finally {
    await pool.end();
  }
}

async function main(): Promise<void> {
  const command = process.argv[2] as TestDbCommand | undefined;
  if (!command || !COMMANDS.has(command)) {
    throw new Error(
      `Unknown test database command "${command ?? ""}". Use one of: ${[...COMMANDS].join(", ")}.`,
    );
  }

  // Validates TEST_DATABASE_URL before any database module or child script loads.
  const target = prepareIsolatedTestDatabaseEnvironment();
  console.log(`Test database target: ${describeTestDatabaseTarget(target)}`);

  switch (command) {
    case "check":
      console.log("TEST_DATABASE_URL accepted by the isolated test database guard.");
      return;
    case "verify":
      await verifyConnection(target);
      return;
    case "migrate":
      // Child processes inherit DATABASE_URL=TEST_DATABASE_URL and test-only defaults.
      await runTsxScript("scripts/migrate.ts", process.env);
      return;
    case "seed": {
      const seedEnv = applyTestSeedEnvironment(process.env);
      await runTsxScript("scripts/seed.ts", seedEnv);
      return;
    }
    case "seed-photos":
      await runTsxScript("scripts/seed-photos.ts", process.env);
      return;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Test database command failed.");
  process.exitCode = 1;
});
