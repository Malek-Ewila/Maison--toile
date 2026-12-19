import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  decimal,
  index,
  int,
  mysqlTable,
  primaryKey,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/mysql-core";
import { user } from "./auth";
import { roomTypes } from "./catalog";

/**
 * Nightly rate for a room type at an exact guest count (1..max_guests).
 * The matrix is complete: one row per guest count for every room type.
 */
export const roomTypeBaseRates = mysqlTable(
  "room_type_base_rates",
  {
    roomTypeId: varchar("room_type_id", { length: 36 })
      .notNull()
      .references(() => roomTypes.id, { onDelete: "cascade" }),
    guestCount: int("guest_count").notNull(),
    nightlyRateMinor: int("nightly_rate_minor").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.roomTypeId, table.guestCount] }),
    check("room_type_base_rates_guest_count_check", sql`${table.guestCount} >= 1`),
    check("room_type_base_rates_rate_check", sql`${table.nightlyRateMinor} > 0`),
  ],
);

/**
 * Admin-defined date-range pricing override for a room type. Ranges are night
 * dates [start_date, end_date). Non-overlap per room type is enforced by the
 * pricing service inside a transaction (MySQL has no range exclusion constraint).
 */
export const rateRules = mysqlTable(
  "rate_rules",
  {
    id: varchar("id", { length: 36 })
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    roomTypeId: varchar("room_type_id", { length: 36 })
      .notNull()
      .references(() => roomTypes.id, { onDelete: "cascade" }),
    label: varchar("label", { length: 120 }).notNull(),
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }).notNull(),
    createdByUserId: varchar("created_by_user_id", { length: 64 }).references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("rate_rules_room_type_dates_idx").on(
      table.roomTypeId,
      table.startDate,
      table.endDate,
    ),
    check("rate_rules_date_order_check", sql`${table.startDate} < ${table.endDate}`),
  ],
);

/** Complete nightly-rate matrix for a date-range override. */
export const rateRuleRates = mysqlTable(
  "rate_rule_rates",
  {
    rateRuleId: varchar("rate_rule_id", { length: 36 })
      .notNull()
      .references(() => rateRules.id, { onDelete: "cascade" }),
    guestCount: int("guest_count").notNull(),
    nightlyRateMinor: int("nightly_rate_minor").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.rateRuleId, table.guestCount] }),
    check("rate_rule_rates_guest_count_check", sql`${table.guestCount} >= 1`),
    check("rate_rule_rates_rate_check", sql`${table.nightlyRateMinor} > 0`),
  ],
);

/**
 * Simple percentage offer. The best single eligible offer applies; offers never
 * stack. Eligibility is constrained to a stay check-in window, a minimum night
 * count and the room types listed in offer_room_types.
 */
export const offers = mysqlTable(
  "offers",
  {
    id: varchar("id", { length: 36 })
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    name: varchar("name", { length: 120 }).notNull(),
    description: text("description"),
    discountPercent: decimal("discount_percent", { precision: 5, scale: 2 }).notNull(),
    minNights: int("min_nights").default(1).notNull(),
    validFrom: date("valid_from", { mode: "string" }).notNull(),
    validTo: date("valid_to", { mode: "string" }).notNull(),
    active: boolean("active").default(true).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("offers_active_window_idx").on(table.active, table.validFrom, table.validTo),
    check(
      "offers_discount_percent_check",
      sql`${table.discountPercent} > 0 AND ${table.discountPercent} <= 100`,
    ),
    check("offers_min_nights_check", sql`${table.minNights} >= 1`),
    check("offers_valid_window_check", sql`${table.validFrom} <= ${table.validTo}`),
  ],
);

export const offerRoomTypes = mysqlTable(
  "offer_room_types",
  {
    offerId: varchar("offer_id", { length: 36 })
      .notNull()
      .references(() => offers.id, { onDelete: "cascade" }),
    roomTypeId: varchar("room_type_id", { length: 36 })
      .notNull()
      .references(() => roomTypes.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.offerId, table.roomTypeId] }),
    index("offer_room_types_room_type_id_idx").on(table.roomTypeId),
  ],
);
