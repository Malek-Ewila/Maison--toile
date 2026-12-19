import type { Pool, RowDataPacket } from "mysql2/promise";

/** The 20 approved Maison Étoile tables. */
export const KNOWN_TABLES = [
  "user",
  "session",
  "account",
  "verification",
  "room_types",
  "rooms",
  "room_photos",
  "room_occupancy",
  "room_blocks",
  "room_type_base_rates",
  "rate_rules",
  "rate_rule_rates",
  "offers",
  "offer_room_types",
  "reservations",
  "reservation_nights",
  "payments",
  "cancellation_requests",
  "audit_logs",
  "settings",
] as const;

export type DatabaseSnapshot = {
  databaseName: string | null;
  serverVersion: string;
  requireSecureTransport: number;
  tableCount: number;
  tableNames: string[];
  migrationTable: boolean;
  migrationCount: number | null;
  rowCounts: Record<string, number>;
  tlsVersion: string | null;
  tlsCipher: string | null;
};

type StatusRow = RowDataPacket & { Variable_name: string; Value: string };

async function readStatus(pool: Pool, variable: string): Promise<string | null> {
  const [rows] = await pool.query<StatusRow[]>("SHOW STATUS LIKE ?", [variable]);
  return rows[0]?.Value ?? null;
}

/**
 * Read-only inspection of the target database. Nothing here creates, updates or
 * drops data, so it is safe to run before migrations or seeding.
 */
export async function inspectDatabase(pool: Pool): Promise<DatabaseSnapshot> {
  const [metaRows] = await pool.query<RowDataPacket[]>(
    "SELECT DATABASE() AS databaseName, VERSION() AS serverVersion, @@require_secure_transport AS requireSecureTransport",
  );
  const meta = metaRows[0] as
    | { databaseName: string | null; serverVersion: string; requireSecureTransport: number }
    | undefined;

  const [tableRows] = await pool.query<RowDataPacket[]>(
    "SELECT table_name AS tableName FROM information_schema.tables WHERE table_schema = DATABASE() ORDER BY table_name",
  );
  const tableNames = tableRows.map((row) => String(row.tableName));
  const migrationTable = tableNames.includes("__drizzle_migrations");

  let migrationCount: number | null = null;
  if (migrationTable) {
    const [migrationRows] = await pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS count FROM `__drizzle_migrations`",
    );
    migrationCount = Number(migrationRows[0]?.count ?? 0);
  }

  const rowCounts: Record<string, number> = {};
  await Promise.all(
    KNOWN_TABLES.filter((table) => tableNames.includes(table)).map(async (table) => {
      const [countRows] = await pool.query<RowDataPacket[]>(
        `SELECT COUNT(*) AS count FROM \`${table}\``,
      );
      rowCounts[table] = Number(countRows[0]?.count ?? 0);
    }),
  );

  return {
    databaseName: meta?.databaseName ?? null,
    serverVersion: String(meta?.serverVersion ?? "unknown"),
    requireSecureTransport: Number(meta?.requireSecureTransport ?? 0),
    tableCount: tableNames.length,
    tableNames,
    migrationTable,
    migrationCount,
    rowCounts,
    tlsVersion: await readStatus(pool, "Ssl_version"),
    tlsCipher: await readStatus(pool, "Ssl_cipher"),
  };
}

export function formatRowCounts(snapshot: DatabaseSnapshot): string[] {
  return Object.entries(snapshot.rowCounts)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([table, count]) => `${table}=${count}`);
}
