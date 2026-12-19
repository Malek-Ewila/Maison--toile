import { sql } from "drizzle-orm";
import {
  char,
  check,
  date,
  decimal,
  index,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";
import { user } from "./auth";
import { rooms, roomTypes } from "./catalog";
import { offers, rateRules } from "./pricing";

export const reservationStatusValues = [
  "pending_payment",
  "confirmed",
  "checked_in",
  "checked_out",
  "cancelled",
  "expired",
] as const;

export const reservationSourceValues = ["online", "phone"] as const;

export const paymentStatusValues = [
  "pending",
  "succeeded",
  "failed",
  "exception",
] as const;

export const cancellationInitiatorValues = ["guest", "staff"] as const;

export const cancellationRequestStatusValues = [
  "submitted",
  "approved",
  "declined",
] as const;

export const refundDecisionValues = ["none", "partial", "full"] as const;

export const refundStatusValues = ["recorded_not_processed"] as const;

export type ReservationStatus = (typeof reservationStatusValues)[number];
export type ReservationSource = (typeof reservationSourceValues)[number];
export type PaymentStatus = (typeof paymentStatusValues)[number];
export type CancellationRequestStatus =
  (typeof cancellationRequestStatusValues)[number];
export type RefundDecision = (typeof refundDecisionValues)[number];

/**
 * A reservation owns a specific physical room for the night range
 * [check_in_date, check_out_date). The actual night-by-night lock lives in
 * room_occupancy; this table stores the commercial and guest record.
 *
 * Price columns are immutable snapshots for the booking once created; only an
 * explicit staff modification re-prices them. Online bookings are confirmed
 * automatically when the 25% deposit succeeds.
 */
export const reservations = mysqlTable(
  "reservations",
  {
    id: varchar("id", { length: 36 })
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    reference: varchar("reference", { length: 24 }).notNull(),
    roomId: varchar("room_id", { length: 36 })
      .notNull()
      .references(() => rooms.id, { onDelete: "restrict" }),
    roomTypeId: varchar("room_type_id", { length: 36 })
      .notNull()
      .references(() => roomTypes.id, { onDelete: "restrict" }),
    guestName: varchar("guest_name", { length: 200 }).notNull(),
    guestEmail: varchar("guest_email", { length: 254 }).notNull(),
    guestPhone: varchar("guest_phone", { length: 32 }).notNull(),
    guestCount: int("guest_count").notNull(),
    checkInDate: date("check_in_date", { mode: "string" }).notNull(),
    checkOutDate: date("check_out_date", { mode: "string" }).notNull(),
    status: mysqlEnum("status", reservationStatusValues)
      .default("pending_payment")
      .notNull(),
    source: mysqlEnum("source", reservationSourceValues).notNull(),
    currency: char("currency", { length: 3 }).default("EGP").notNull(),
    subtotalMinor: int("subtotal_minor").notNull(),
    discountMinor: int("discount_minor").default(0).notNull(),
    feesMinor: int("fees_minor").default(0).notNull(),
    totalMinor: int("total_minor").notNull(),
    depositRatePercent: decimal("deposit_rate_percent", {
      precision: 5,
      scale: 2,
    }).notNull(),
    depositDueMinor: int("deposit_due_minor").notNull(),
    offerId: varchar("offer_id", { length: 36 }).references(() => offers.id, {
      onDelete: "set null",
    }),
    offerName: varchar("offer_name", { length: 120 }),
    holdExpiresAt: timestamp("hold_expires_at"),
    confirmedAt: timestamp("confirmed_at"),
    cancelledAt: timestamp("cancelled_at"),
    checkedInAt: timestamp("checked_in_at"),
    checkedOutAt: timestamp("checked_out_at"),
    cancellationPolicyText: text("cancellation_policy_text").notNull(),
    specialRequests: text("special_requests"),
    createdByUserId: varchar("created_by_user_id", { length: 64 }).references(
      () => user.id,
      { onDelete: "set null" },
    ),
    updatedByUserId: varchar("updated_by_user_id", { length: 64 }).references(
      () => user.id,
      { onDelete: "set null" },
    ),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("reservations_reference_unique").on(table.reference),
    index("reservations_room_stay_idx").on(
      table.roomId,
      table.checkInDate,
      table.checkOutDate,
    ),
    index("reservations_status_hold_idx").on(table.status, table.holdExpiresAt),
    index("reservations_guest_email_idx").on(table.guestEmail),
    index("reservations_stay_dates_idx").on(table.checkInDate, table.checkOutDate),
    index("reservations_room_type_id_idx").on(table.roomTypeId),
    check("reservations_guest_count_check", sql`${table.guestCount} >= 1`),
    check(
      "reservations_date_order_check",
      sql`${table.checkInDate} < ${table.checkOutDate}`,
    ),
    check(
      "reservations_amounts_non_negative_check",
      sql`${table.subtotalMinor} >= 0 AND ${table.discountMinor} >= 0 AND ${table.feesMinor} >= 0 AND ${table.totalMinor} >= 0 AND ${table.depositDueMinor} >= 0`,
    ),
    check(
      "reservations_total_equation_check",
      sql`${table.totalMinor} = ${table.subtotalMinor} - ${table.discountMinor} + ${table.feesMinor}`,
    ),
    check(
      "reservations_deposit_rate_check",
      sql`${table.depositRatePercent} > 0 AND ${table.depositRatePercent} <= 100`,
    ),
    check(
      "reservations_deposit_due_check",
      sql`${table.depositDueMinor} <= ${table.totalMinor}`,
    ),
  ],
);

/**
 * Immutable per-night price snapshot for a reservation. Every night in
 * [check_in_date, check_out_date) has one row; the check-out night is excluded.
 */
export const reservationNights = mysqlTable(
  "reservation_nights",
  {
    reservationId: varchar("reservation_id", { length: 36 })
      .notNull()
      .references(() => reservations.id, { onDelete: "cascade" }),
    stayDate: date("stay_date", { mode: "string" }).notNull(),
    guestCount: int("guest_count").notNull(),
    baseRateMinor: int("base_rate_minor").notNull(),
    discountMinor: int("discount_minor").default(0).notNull(),
    netRateMinor: int("net_rate_minor").notNull(),
    rateRuleId: varchar("rate_rule_id", { length: 36 }).references(
      () => rateRules.id,
      { onDelete: "set null" },
    ),
    rateLabel: varchar("rate_label", { length: 120 }),
    offerId: varchar("offer_id", { length: 36 }).references(() => offers.id, {
      onDelete: "set null",
    }),
    offerName: varchar("offer_name", { length: 120 }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.reservationId, table.stayDate] }),
    index("reservation_nights_stay_date_idx").on(table.stayDate),
    index("reservation_nights_rate_rule_id_idx").on(table.rateRuleId),
    check(
      "reservation_nights_guest_count_check",
      sql`${table.guestCount} >= 1`,
    ),
    check(
      "reservation_nights_amounts_check",
      sql`${table.baseRateMinor} >= 0 AND ${table.discountMinor} >= 0 AND ${table.netRateMinor} >= 0`,
    ),
    check(
      "reservation_nights_net_equation_check",
      sql`${table.netRateMinor} = ${table.baseRateMinor} - ${table.discountMinor}`,
    ),
  ],
);

/**
 * Online deposit payment records. Refunds are never processed automatically;
 * approved cancellation refund decisions live on cancellation_requests.
 */
export const payments = mysqlTable(
  "payments",
  {
    id: varchar("id", { length: 36 })
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    reservationId: varchar("reservation_id", { length: 36 })
      .notNull()
      .references(() => reservations.id, { onDelete: "cascade" }),
    provider: varchar("provider", { length: 32 }).default("demo").notNull(),
    providerRef: varchar("provider_ref", { length: 191 }),
    status: mysqlEnum("status", paymentStatusValues).default("pending").notNull(),
    amountMinor: int("amount_minor").notNull(),
    currency: char("currency", { length: 3 }).default("EGP").notNull(),
    idempotencyKey: varchar("idempotency_key", { length: 128 }).notNull(),
    failureReason: varchar("failure_reason", { length: 255 }),
    metadata: json("metadata").$type<Record<string, unknown>>(),
    processedAt: timestamp("processed_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("payments_provider_ref_unique").on(table.providerRef),
    uniqueIndex("payments_idempotency_key_unique").on(table.idempotencyKey),
    index("payments_reservation_id_idx").on(table.reservationId),
    index("payments_status_idx").on(table.status),
    check("payments_amount_check", sql`${table.amountMinor} > 0`),
  ],
);

/**
 * Guest-initiated cancellation requests and staff-initiated cancellations.
 *
 * A submitted request does not cancel the reservation. Only staff can approve
 * or decline one. Approved rows (including direct staff cancellations) must
 * carry a staff reason, a refund decision, its amount and the single
 * "recorded_not_processed" refund state — no automatic refunds exist.
 */
export const cancellationRequests = mysqlTable(
  "cancellation_requests",
  {
    id: varchar("id", { length: 36 })
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    reservationId: varchar("reservation_id", { length: 36 })
      .notNull()
      .references(() => reservations.id, { onDelete: "cascade" }),
    initiatedBy: mysqlEnum("initiated_by", cancellationInitiatorValues).notNull(),
    guestReason: text("guest_reason"),
    status: mysqlEnum("status", cancellationRequestStatusValues)
      .default("submitted")
      .notNull(),
    reviewedByUserId: varchar("reviewed_by_user_id", { length: 64 }).references(
      () => user.id,
      { onDelete: "restrict" },
    ),
    reviewedAt: timestamp("reviewed_at"),
    staffReason: text("staff_reason"),
    refundDecision: mysqlEnum("refund_decision", refundDecisionValues),
    refundAmountMinor: int("refund_amount_minor"),
    refundStatus: mysqlEnum("refund_status", refundStatusValues),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("cancellation_requests_reservation_status_idx").on(
      table.reservationId,
      table.status,
    ),
    index("cancellation_requests_reviewed_by_idx").on(table.reviewedByUserId),
    check(
      "cancellation_requests_lifecycle_check",
      sql`(
        ${table.status} = 'submitted'
        AND ${table.reviewedByUserId} IS NULL
        AND ${table.reviewedAt} IS NULL
        AND ${table.staffReason} IS NULL
        AND ${table.refundDecision} IS NULL
        AND ${table.refundAmountMinor} IS NULL
        AND ${table.refundStatus} IS NULL
      ) OR (
        ${table.status} = 'declined'
        AND ${table.reviewedByUserId} IS NOT NULL
        AND ${table.reviewedAt} IS NOT NULL
        AND CHAR_LENGTH(TRIM(${table.staffReason})) > 0
        AND ${table.refundDecision} IS NULL
        AND ${table.refundAmountMinor} IS NULL
        AND ${table.refundStatus} IS NULL
      ) OR (
        ${table.status} = 'approved'
        AND ${table.reviewedByUserId} IS NOT NULL
        AND ${table.reviewedAt} IS NOT NULL
        AND CHAR_LENGTH(TRIM(${table.staffReason})) > 0
        AND ${table.refundDecision} IS NOT NULL
        AND ${table.refundAmountMinor} IS NOT NULL
        AND ${table.refundAmountMinor} >= 0
        AND ${table.refundStatus} = 'recorded_not_processed'
      )`,
    ),
  ],
);
