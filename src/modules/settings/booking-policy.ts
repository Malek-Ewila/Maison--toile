import { z } from "zod";

/**
 * Database-backed booking and cancellation settings.
 *
 * Seeded by `npm run db:seed`, snapshotted onto each reservation as needed and
 * editable by an administrator later. The defaults below are the approved
 * Maison Étoile rules for this build.
 */
export const SETTING_KEYS = {
  booking: "booking",
  cancellationPolicy: "cancellation_policy",
} as const;

export type SettingKey = (typeof SETTING_KEYS)[keyof typeof SETTING_KEYS];

export const bookingSettingsSchema = z.object({
  currency: z.literal("EGP"),
  /** Deposit share of the booking total, e.g. 25 for 25%. */
  depositRatePercent: z.number().min(1).max(100),
  /** Minutes an unpaid online booking holds its room-nights. */
  holdMinutes: z.number().int().min(1).max(24 * 60),
  autoConfirmOnline: z.boolean(),
  taxesAndFeesEnabled: z.boolean(),
  feesMinor: z.number().int().min(0),
  hotelTimezone: z.string().min(1),
});

export type BookingSettings = z.infer<typeof bookingSettingsSchema>;

export const DEFAULT_BOOKING_SETTINGS: BookingSettings = {
  currency: "EGP",
  depositRatePercent: 25,
  holdMinutes: 15,
  autoConfirmOnline: true,
  taxesAndFeesEnabled: false,
  feesMinor: 0,
  hotelTimezone: "Africa/Cairo",
};

export const cancellationPolicySchema = z.object({
  /** Guest-facing notice. Non-committal by default. */
  notice: z.string().trim().min(1),
  /** Optional cut-off in hours before check-in. `null` until configured. */
  deadlineHoursBeforeCheckIn: z.number().int().min(0).max(24 * 365).nullable(),
  /** Optional refund share before the cut-off. `null` until configured. */
  refundPercentBeforeDeadline: z.number().int().min(0).max(100).nullable(),
});

export type CancellationPolicy = z.infer<typeof cancellationPolicySchema>;

export const DEFAULT_CANCELLATION_POLICY: CancellationPolicy = {
  notice:
    "Submitting a cancellation request does not cancel a reservation or release the room. Every request is reviewed by our team; any refund is discretionary, confirmed in writing and recorded only — no automatic refund is issued. Your room remains reserved until our team confirms the cancellation.",
  deadlineHoursBeforeCheckIn: null,
  refundPercentBeforeDeadline: null,
};
