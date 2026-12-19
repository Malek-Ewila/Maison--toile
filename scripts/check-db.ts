import "dotenv/config";
import { pool } from "../src/db";
import { databaseConfigFromEnv, describeTlsMode } from "../src/db/config";
import { formatRowCounts, inspectDatabase } from "./database-inspection";

function reportConnectionError(error: unknown): void {
  const code = (error as { code?: string }).code;
  if (code === "ENOTFOUND") {
    console.error(
      "Could not resolve the database host (ENOTFOUND). Railway *.railway.internal hostnames only resolve inside Railway. From this machine use the service's MYSQL_PUBLIC_URL as DATABASE_URL.",
    );
    return;
  }
  if (
    code === "UNABLE_TO_VERIFY_LEAF_SIGNATURE" ||
    code === "SELF_SIGNED_CERT_IN_CHAIN" ||
    code === "DEPTH_ZERO_SELF_SIGNED_CERT"
  ) {
    console.error("Database TLS certificate verification failed. Check DATABASE_SSL_CA.");
    return;
  }
  console.error(`Database check failed${code ? ` (${code})` : ""}.`);
}

async function main(): Promise<void> {
  const database = databaseConfigFromEnv();
  console.log(
    `Target: database "${database.database}" — ${describeTlsMode(database.tlsMode)}`,
  );

  const snapshot = await inspectDatabase(pool);
  console.log(`Server: MySQL ${snapshot.serverVersion}`);
  console.log(
    `Tables: ${snapshot.tableCount}; applied migrations: ${
      snapshot.migrationCount === null ? "table missing" : snapshot.migrationCount
    }`,
  );
  console.log(`require_secure_transport: ${snapshot.requireSecureTransport}`);
  console.log(
    `Connection TLS: ${snapshot.tlsVersion ?? "none"}${snapshot.tlsCipher ? ` / ${snapshot.tlsCipher}` : ""}`,
  );
  const counts = formatRowCounts(snapshot);
  console.log(`Rows: ${counts.length > 0 ? counts.join(", ") : "(no known tables yet)"}`);
}

main()
  .catch((error: unknown) => {
    reportConnectionError(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
