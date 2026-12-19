import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import { env } from "@/lib/env";
import { databaseConfigFromEnv } from "./config";
import * as schema from "./schema";

function createPool() {
  const database = databaseConfigFromEnv({
    DATABASE_URL: env.DATABASE_URL,
    DATABASE_SSL_CA: env.DATABASE_SSL_CA,
    NODE_ENV: env.NODE_ENV,
  });

  const created = mysql.createPool({
    host: database.host,
    port: database.port,
    user: database.user,
    password: database.password,
    database: database.database,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    timezone: "Z",
    charset: "utf8mb4",
    // Local and Railway-private connections have no public TLS endpoint.
    // Public Railway endpoints require TLS with a pinned CA (never unverified).
    ...(database.ssl ? { ssl: database.ssl } : {}),
    ...(database.allowPublicKeyRetrieval ? { allowPublicKeyRetrieval: true } : {}),
  });

  // Pin every pooled connection to UTC. Without this, `timezone: "Z"` makes
  // mysql2 encode JS Dates as UTC strings while MySQL still interprets them in
  // the server's local session time zone, so DEFAULT now() columns and
  // application-supplied timestamps would drift apart by the UTC offset.
  // Hold expiry and every other booking deadline depend on this being exact.
  created.pool.on("connection", (connection) => {
    connection.query("SET time_zone = '+00:00'");
  });

  return created;
}

const globalForDb = globalThis as typeof globalThis & {
  __maisonEtoilePool?: mysql.Pool;
};

export const pool = globalForDb.__maisonEtoilePool ?? createPool();

// Reuse the pool across hot reloads in development so connections do not leak.
if (env.NODE_ENV !== "production") {
  globalForDb.__maisonEtoilePool = pool;
}

export const db = drizzle(pool, { schema, mode: "default" });

export type Database = typeof db;
