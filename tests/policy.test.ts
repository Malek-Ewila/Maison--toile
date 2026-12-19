import { describe, expect, it } from "vitest";
import {
  bookingSettingsSchema,
  cancellationPolicySchema,
  DEFAULT_BOOKING_SETTINGS,
  DEFAULT_CANCELLATION_POLICY,
  SETTING_KEYS,
} from "@/modules/settings/booking-policy";

describe("booking settings defaults", () => {
  it("encode the approved Day 1 booking rules", () => {
    expect(DEFAULT_BOOKING_SETTINGS).toEqual({
      currency: "EGP",
      depositRatePercent: 25,
      holdMinutes: 15,
      autoConfirmOnline: true,
      taxesAndFeesEnabled: false,
      feesMinor: 0,
      hotelTimezone: "Africa/Cairo",
    });
    expect(bookingSettingsSchema.parse(DEFAULT_BOOKING_SETTINGS)).toEqual(DEFAULT_BOOKING_SETTINGS);
  });

  it("rejects unsupported currencies and invalid numbers", () => {
    expect(
      bookingSettingsSchema.safeParse({ ...DEFAULT_BOOKING_SETTINGS, currency: "USD" }).success,
    ).toBe(false);
    expect(
      bookingSettingsSchema.safeParse({ ...DEFAULT_BOOKING_SETTINGS, depositRatePercent: 0 })
        .success,
    ).toBe(false);
    expect(
      bookingSettingsSchema.safeParse({ ...DEFAULT_BOOKING_SETTINGS, holdMinutes: 0 }).success,
    ).toBe(false);
    expect(
      bookingSettingsSchema.safeParse({ ...DEFAULT_BOOKING_SETTINGS, feesMinor: -1 }).success,
    ).toBe(false);
  });
});

describe("cancellation policy defaults", () => {
  it("are non-committal until an administrator configures a policy", () => {
    expect(cancellationPolicySchema.parse(DEFAULT_CANCELLATION_POLICY)).toEqual(
      DEFAULT_CANCELLATION_POLICY,
    );
    expect(DEFAULT_CANCELLATION_POLICY.deadlineHoursBeforeCheckIn).toBeNull();
    expect(DEFAULT_CANCELLATION_POLICY.refundPercentBeforeDeadline).toBeNull();
    expect(DEFAULT_CANCELLATION_POLICY.notice).toMatch(/does not cancel/i);
    expect(DEFAULT_CANCELLATION_POLICY.notice).toMatch(/no automatic refund/i);
  });

  it("requires a notice and validates optional rules when present", () => {
    expect(cancellationPolicySchema.safeParse({ ...DEFAULT_CANCELLATION_POLICY, notice: " " }).success).toBe(
      false,
    );
    expect(
      cancellationPolicySchema.safeParse({
        ...DEFAULT_CANCELLATION_POLICY,
        deadlineHoursBeforeCheckIn: 48,
        refundPercentBeforeDeadline: 100,
      }).success,
    ).toBe(true);
    expect(
      cancellationPolicySchema.safeParse({
        ...DEFAULT_CANCELLATION_POLICY,
        refundPercentBeforeDeadline: 101,
      }).success,
    ).toBe(false);
  });

  it("uses stable setting keys", () => {
    expect(SETTING_KEYS).toEqual({ booking: "booking", cancellationPolicy: "cancellation_policy" });
  });
});
