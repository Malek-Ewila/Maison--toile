import "dotenv/config";
import { defineConfig } from "drizzle-kit";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is required to run Drizzle Kit. Copy .env.example to .env.");
}

const url = new URL(process.env.DATABASE_URL);

export default defineConfig({
  schema: "./src/db/schema/index.ts",
  out: "./drizzle",
  dialect: "mysql",
  dbCredentials: {
    host: url.hostname,
    port: url.port ? Number(url.port) : 3306,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.replace(/^\//, "")),
    // MySQL 8.4 defaults to caching_sha2_password. Connecting over TLS lets the
    // driver complete the handshake without allowing public-key retrieval.
    // The bundled server certificate is self-signed locally; pin a real CA in
    // production.
    ssl: { rejectUnauthorized: false },
  },
  strict: true,
  verbose: true,
});
