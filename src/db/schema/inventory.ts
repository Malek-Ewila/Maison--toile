import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  mysqlTable,
  primaryKey,
  timestamp,
  varchar,
} from "drizzle-orm/mysql-core";
import { user } from "./auth";
import { reservations } from "./booking";
import { rooms } from "./catalog";

/**
 * Admin-maintained room closure (maintenance, owner use, etc.) over the night
 * range [start_date, end_date). Each night is materialised in room_occupancy.
 */
export const roomBlocks = mysqlTable(
  "room_blocks",
  {
    id: varchar("id", { length: 36 })
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    roomId: varchar("room_id", { length: 36 })
      .notNull()
      .references(() => rooms.id, { onDelete: "restrict" }),
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }).notNull(),
    reason: varchar("reason", { length: 255 }).notNull(),
    createdByUserId: varchar("created_by_user_id", { length: 64 })
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("room_blocks_room_dates_idx").on(
      table.roomId,
      table.startDate,
      table.endDate,
    ),
    check("room_blocks_date_order_check", sql`${table.startDate} < ${table.endDate}`),
  ],
);

/**
 * The single source of truth for who owns a physical room on a given night.
 * One row exists for every pending hold, confirmed/in-house/checked-out stay
 * and manual block. A missing row means the room-night is free.
 *
 * PRIMARY KEY (room_id, stay_date) is the database-level guarantee against
 * overlapping reservations: two owners can never hold the same room-night,
 * regardless of application concurrency.
 */
export const roomOccupancy = mysqlTable(
  "room_occupancy",
  {
    roomId: varchar("room_id", { length: 36 })
      .notNull()
      .references(() => rooms.id, { onDelete: "restrict" }),
    stayDate: date("stay_date", { mode: "string" }).notNull(),
    // RESTRICT (not CASCADE) because both columns take part in the owner CHECK
    // constraint below — MySQL forbids CHECK columns with cascading FK actions —
    // and because an occupied night should never disappear with its parent.
    reservationId: varchar("reservation_id", { length: 36 }).references(
      () => reservations.id,
      { onDelete: "restrict" },
    ),
    roomBlockId: varchar("room_block_id", { length: 36 }).references(
      () => roomBlocks.id,
      { onDelete: "restrict" },
    ),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.roomId, table.stayDate] }),
    index("room_occupancy_reservation_id_idx").on(table.reservationId),
    index("room_occupancy_room_block_id_idx").on(table.roomBlockId),
    index("room_occupancy_stay_date_idx").on(table.stayDate),
    check(
      "room_occupancy_single_owner_check",
      sql`(
        ${table.reservationId} IS NOT NULL AND ${table.roomBlockId} IS NULL
      ) OR (
        ${table.reservationId} IS NULL AND ${table.roomBlockId} IS NOT NULL
      )`,
    ),
  ],
);
