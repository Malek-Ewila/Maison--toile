import "dotenv/config";
import { defineConfig } from "drizzle-kit";
import { databaseConfigFromEnv } from "./src/db/config";

const database = databaseConfigFromEnv();

export default defineConfig({
  schema: "./src/db/schema/index.ts",
  out: "./drizzle",
  dialect: "mysql",
  dbCredentials: {
    host: database.host,
    port: database.port,
    user: database.user,
    password: database.password,
    database: database.database,
    // Drizzle Kit's MySQL credential type accepts the CA and rejection flag.
    // Migrations run through `npm run db:migrate` (scripts/migrate.ts), which
    // uses the shared mysql2 pool and supports Railway's private network.
    ...(database.ssl
      ? { ssl: { ca: database.ssl.ca, rejectUnauthorized: database.ssl.rejectUnauthorized } }
      : {}),
  },
  strict: true,
  verbose: true,
});
