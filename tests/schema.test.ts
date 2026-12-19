import { getTableConfig, type MySqlTable } from "drizzle-orm/mysql-core";
import { describe, expect, it } from "vitest";
import {
  cancellationRequests,
  payments,
  reservationNights,
  reservations,
  roomOccupancy,
  roomTypeBaseRates,
  rooms,
  settings,
} from "@/db/schema";

function columnNames(table: MySqlTable) {
  return getTableConfig(table).columns.map((column) => column.name);
}

function primaryKeyColumns(table: MySqlTable) {
  const config = getTableConfig(table);
  expect(config.primaryKeys).toHaveLength(1);
  return config.primaryKeys[0].columns.map((column) => column.name);
}

function checkNames(table: MySqlTable) {
  return getTableConfig(table).checks.map((constraint) => constraint.name);
}

describe("database schema invariants", () => {
  it("locks a single room-night owner through the room_occupancy composite primary key", () => {
    expect(primaryKeyColumns(roomOccupancy)).toEqual(["room_id", "stay_date"]);
    expect(checkNames(roomOccupancy)).toContain("room_occupancy_single_owner_check");
    expect(columnNames(roomOccupancy)).toEqual(
      expect.arrayContaining(["reservation_id", "room_block_id", "stay_date"]),
    );
  });

  it("keys per-night reservation snapshots by reservation and stay date", () => {
    expect(primaryKeyColumns(reservationNights)).toEqual(["reservation_id", "stay_date"]);
    expect(checkNames(reservationNights)).toContain("reservation_nights_net_equation_check");
  });

  it("stores a complete pricing matrix per room type keyed by guest count", () => {
    expect(primaryKeyColumns(roomTypeBaseRates)).toEqual(["room_type_id", "guest_count"]);
    expect(checkNames(roomTypeBaseRates)).toEqual(
      expect.arrayContaining([
        "room_type_base_rates_guest_count_check",
        "room_type_base_rates_rate_check",
      ]),
    );
  });

  it("keeps reservation references and payment keys unique", () => {
    const reservationIndexes = getTableConfig(reservations).indexes;
    const paymentIndexes = getTableConfig(payments).indexes;

    expect(reservationIndexes.find((index) => index.config.name === "reservations_reference_unique")?.config.unique).toBe(true);
    expect(paymentIndexes.find((index) => index.config.name === "payments_provider_ref_unique")?.config.unique).toBe(true);
    expect(paymentIndexes.find((index) => index.config.name === "payments_idempotency_key_unique")?.config.unique).toBe(true);
  });

  it("guards reservation totals, deposit bounds and cancellation review states with checks", () => {
    expect(checkNames(reservations)).toEqual(
      expect.arrayContaining([
        "reservations_date_order_check",
        "reservations_total_equation_check",
        "reservations_deposit_rate_check",
        "reservations_deposit_due_check",
      ]),
    );
    expect(checkNames(cancellationRequests)).toContain("cancellation_requests_lifecycle_check");
    expect(columnNames(cancellationRequests)).toEqual(
      expect.arrayContaining(["refund_decision", "refund_amount_minor", "refund_status"]),
    );
  });

  it("keeps settings keyed by a string key and rooms labelled uniquely", () => {
    const settingsKey = getTableConfig(settings).columns.find((column) => column.name === "key");
    expect(settingsKey?.primary).toBe(true);
    const roomIndexes = getTableConfig(rooms).indexes;
    expect(roomIndexes.find((index) => index.config.name === "rooms_label_unique")?.config.unique).toBe(true);
  });
});
