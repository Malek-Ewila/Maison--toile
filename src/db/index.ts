import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import { env } from "@/lib/env";
import * as schema from "./schema";

function createPool() {
  const url = new URL(env.DATABASE_URL);

  const created = mysql.createPool({
    host: url.hostname,
    port: url.port ? Number(url.port) : 3306,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.replace(/^\//, "")),
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    timezone: "Z",
    charset: "utf8mb4",
    // See drizzle.config.ts: MySQL 8.4 uses caching_sha2_password and the local
    // server certificate is self-signed. Pin a trusted CA outside local dev.
    ssl: { rejectUnauthorized: false },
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
