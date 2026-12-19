import { sql } from "drizzle-orm";
import {
  check,
  index,
  json,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/mysql-core";
import { user } from "./auth";
import { reservations } from "./booking";

export const auditActorTypeValues = ["staff", "system", "guest"] as const;
export type AuditActorType = (typeof auditActorTypeValues)[number];

/**
 * Append-only activity record. Staff mutations write an audit row inside the
 * same transaction as the change they describe. Reservation timeline views
 * query by reservation_id; the admin activity log queries across all rows.
 */
export const auditLogs = mysqlTable(
  "audit_logs",
  {
    id: varchar("id", { length: 36 })
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    actorType: mysqlEnum("actor_type", auditActorTypeValues).notNull(),
    // Staff accounts are deactivated (`user.active = false`), never deleted, so
    // the audit trail keeps its actor reference. RESTRICT is also required by
    // MySQL because this column participates in a CHECK constraint.
    actorUserId: varchar("actor_user_id", { length: 64 }).references(() => user.id, {
      onDelete: "restrict",
    }),
    action: varchar("action", { length: 80 }).notNull(),
    entityType: varchar("entity_type", { length: 40 }).notNull(),
    entityId: varchar("entity_id", { length: 64 }),
    reservationId: varchar("reservation_id", { length: 36 }).references(
      () => reservations.id,
      { onDelete: "set null" },
    ),
    summary: text("summary"),
    metadata: json("metadata").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("audit_logs_reservation_created_idx").on(
      table.reservationId,
      table.createdAt,
    ),
    index("audit_logs_created_at_idx").on(table.createdAt),
    index("audit_logs_actor_user_id_idx").on(table.actorUserId),
    index("audit_logs_entity_idx").on(table.entityType, table.entityId),
    check(
      "audit_logs_staff_actor_check",
      sql`${table.actorType} <> 'staff' OR ${table.actorUserId} IS NOT NULL`,
    ),
  ],
);

/**
 * Database-backed configuration. Values are validated by typed schemas in
 * src/modules/settings; cancellation policy lives here so an administrator can
 * define deadlines and refund guidance later without a schema rewrite.
 */
export const settings = mysqlTable("settings", {
  key: varchar("key", { length: 100 }).primaryKey(),
  value: json("value").$type<Record<string, unknown>>().notNull(),
  updatedByUserId: varchar("updated_by_user_id", { length: 64 }).references(
    () => user.id,
    { onDelete: "set null" },
  ),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
