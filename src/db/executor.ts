import type { db } from "./index";

export type DatabaseClient = typeof db;
export type DatabaseTransaction = Parameters<Parameters<DatabaseClient["transaction"]>[0]>[0];
export type DbExecutor = DatabaseClient | DatabaseTransaction;
