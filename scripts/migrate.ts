import "dotenv/config";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { db, pool } from "../src/db";
import { databaseConfigFromEnv, describeTlsMode } from "../src/db/config";
import { formatRowCounts, inspectDatabase } from "./database-inspection";

/**
 * Apply pending Drizzle migrations to the configured Railway MySQL database.
 *
 * This script never drops, truncates or resets anything. It inspects the target
 * first and refuses to touch a non-empty database that is not already managed
 * by Drizzle.
 */
async function main(): Promise<void> {
  const database = databaseConfigFromEnv();
  console.log(
    `Migrate target: database "${database.database}" — ${describeTlsMode(database.tlsMode)}`,
  );

  const before = await inspectDatabase(pool);
  console.log(
    `Before: ${before.tableCount} table(s), ${
      before.migrationCount === null ? 0 : before.migrationCount
    } recorded migration(s).`,
  );

  if (before.tableCount > 0 && !before.migrationTable) {
    throw new Error(
      "Target contains tables but no __drizzle_migrations table. Refusing to apply migrations to an unmanaged database; inspect it first.",
    );
  }

  if (
    before.migrationTable &&
    before.migrationCount === 0 &&
    before.tableNames.some((name) => name !== "__drizzle_migrations")
  ) {
    throw new Error(
      "Target contains application tables but no recorded migrations. Refusing to apply migrations; inspect it first.",
    );
  }

  await migrate(db, { migrationsFolder: "drizzle" });

  const after = await inspectDatabase(pool);
  console.log(
    `After: ${after.tableCount} table(s), ${after.migrationCount ?? 0} recorded migration(s).`,
  );
  const counts = formatRowCounts(after);
  console.log(`Rows: ${counts.length > 0 ? counts.join(", ") : "(empty database)"}`);
}

main()
  .catch((error: unknown) => {
    const code = (error as { code?: string }).code;
    if (code) {
      console.error(`Migration failed (${code}).`);
      if (code === "ENOTFOUND") {
        console.error(
          "Railway *.railway.internal hostnames only resolve inside Railway. From this machine use MYSQL_PUBLIC_URL as DATABASE_URL.",
        );
      }
    } else {
      console.error(error instanceof Error ? `Migration failed: ${error.message}` : "Migration failed.");
    }
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
