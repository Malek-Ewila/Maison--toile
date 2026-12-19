import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  int,
  json,
  mysqlTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";

/**
 * Room types are what guests browse and book. Physical rooms belong to a type
 * and inherit its occupancy-based nightly rates.
 */
export const roomTypes = mysqlTable(
  "room_types",
  {
    id: varchar("id", { length: 36 })
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    name: varchar("name", { length: 120 }).notNull(),
    slug: varchar("slug", { length: 120 }).notNull(),
    description: text("description").notNull(),
    maxGuests: int("max_guests").notNull(),
    amenities: json("amenities").$type<string[]>().notNull(),
    active: boolean("active").default(true).notNull(),
    sortOrder: int("sort_order").default(0).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("room_types_slug_unique").on(table.slug),
    check("room_types_max_guests_check", sql`${table.maxGuests} >= 1`),
    check("room_types_sort_order_check", sql`${table.sortOrder} >= 0`),
  ],
);

/** A physical sellable room. The 18 rooms of the hotel live here. */
export const rooms = mysqlTable(
  "rooms",
  {
    id: varchar("id", { length: 36 })
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    roomTypeId: varchar("room_type_id", { length: 36 })
      .notNull()
      .references(() => roomTypes.id, { onDelete: "restrict" }),
    label: varchar("label", { length: 20 }).notNull(),
    active: boolean("active").default(true).notNull(),
    notes: text("notes"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("rooms_label_unique").on(table.label),
    index("rooms_room_type_id_idx").on(table.roomTypeId),
  ],
);

export const roomPhotos = mysqlTable(
  "room_photos",
  {
    id: varchar("id", { length: 36 })
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    roomTypeId: varchar("room_type_id", { length: 36 })
      .notNull()
      .references(() => roomTypes.id, { onDelete: "cascade" }),
    url: varchar("url", { length: 1024 }).notNull(),
    altText: varchar("alt_text", { length: 255 }).notNull(),
    sortOrder: int("sort_order").default(0).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("room_photos_room_type_id_idx").on(table.roomTypeId),
    check("room_photos_sort_order_check", sql`${table.sortOrder} >= 0`),
  ],
);
