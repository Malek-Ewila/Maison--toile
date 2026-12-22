/**
 * Client-safe Day 4 booking-flow types, constants and presentation helpers.
 * No database, cookie or environment imports belong in this module.
 */

export const guestPaymentScenarios = ["succeed", "fail", "pending", "error"] as const;
export type GuestPaymentScenario = (typeof guestPaymentScenarios)[number];

export const DEMO_PAYMENT_SCENARIO_OPTIONS: ReadonlyArray<{
  value: GuestPaymentScenario;
  label: string;
  description: string;
}> = [
  {
    value: "succeed",
    label: "Approve payment",
    description: "Succeeds and confirms the reservation if the hold is still valid.",
  },
  {
    value: "fail",
    label: "Decline payment",
    description: "Declines the deposit; the hold stays active for another try.",
  },
  {
    value: "pending",
    label: "Pending payment",
    description: "Leaves the payment pending; the reservation is not confirmed.",
  },
  {
    value: "error",
    label: "Provider error",
    description: "The demo provider errors; the hold stays active for another try.",
  },
];

export function formatHoldRemaining(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function bookingStatusLabel(status: string): string {
  switch (status) {
    case "pending_payment":
      return "Awaiting payment";
    case "confirmed":
      return "Confirmed";
    case "checked_in":
      return "Checked in";
    case "checked_out":
      return "Checked out";
    case "cancelled":
      return "Cancelled";
    case "expired":
      return "Expired";
    default:
      return status;
  }
}

export function bookingStatusTone(status: string): "sea" | "sage" | "terracotta" | "brass" {
  switch (status) {
    case "confirmed":
    case "checked_in":
    case "checked_out":
      return "sage";
    case "pending_payment":
      return "brass";
    case "cancelled":
    case "expired":
      return "terracotta";
    default:
      return "sea";
  }
}

export function paymentStatusLabel(status: string): string {
  switch (status) {
    case "pending":
      return "Pending";
    case "succeeded":
      return "Succeeded";
    case "failed":
      return "Declined";
    case "exception":
      return "Exception recorded";
    default:
      return status;
  }
}

export type GuestPaymentOutcomeLike = {
  paymentStatus: string;
  reservationStatus: string;
  failureReason: string | null;
};

export type GuestPaymentNoticeKind =
  | "failed"
  | "pending"
  | "late_expiry"
  | "already_confirmed"
  | "ownership_lost"
  | "provider_error"
  | "exception";

export type GuestPaymentOutcomeClass = "confirmed" | GuestPaymentNoticeKind;

/**
 * Translate the kernel's deposit outcome into a guest-facing state. Only a
 * succeeded payment on a confirmed reservation is treated as confirmation;
 * every other outcome leaves confirmation to the kernel's own status.
 */
export function classifyGuestPaymentOutcome(
  outcome: GuestPaymentOutcomeLike,
): GuestPaymentOutcomeClass {
  if (outcome.paymentStatus === "succeeded" && outcome.reservationStatus === "confirmed") {
    return "confirmed";
  }
  if (outcome.paymentStatus === "failed") {
    return "failed";
  }
  if (outcome.paymentStatus === "pending") {
    return "pending";
  }
  if (outcome.reservationStatus === "expired") {
    return "late_expiry";
  }
  if (outcome.reservationStatus === "confirmed") {
    return "already_confirmed";
  }
  if (outcome.failureReason && /ownership had been lost|no longer valid/i.test(outcome.failureReason)) {
    return "ownership_lost";
  }
  if (outcome.failureReason && /provider error/i.test(outcome.failureReason)) {
    return "provider_error";
  }
  return "exception";
}

export function guestPaymentNoticeMessage(
  kind: GuestPaymentNoticeKind,
  failureReason?: string | null,
): string {
  switch (kind) {
    case "failed": {
      const reason = failureReason?.trim() || "Demo payment was declined.";
      return `${reason} Your hold is still active until the countdown ends, and you can try again. No real payment was taken.`;
    }
    case "pending":
      return "Your demo payment is pending and has not confirmed the reservation yet. Your hold remains active until the countdown ends; you can try again. No real payment was taken.";
    case "late_expiry":
      return "Your hold expired before the payment could settle, so the reservation was not confirmed and the room was released. No real payment was taken in this demo.";
    case "already_confirmed":
      return "This reservation is already confirmed. This later demo payment attempt was recorded as an exception and was not applied; no real payment was taken.";
    case "ownership_lost":
      return "The payment could not be settled because the room-night hold was no longer valid, so the reservation was not confirmed. No real payment was taken in this demo.";
    case "provider_error":
      return "The demo payment provider could not complete the payment. Your hold is still active until the countdown ends, and you can try again. No real payment was taken.";
    case "exception":
    default:
      return "The payment could not be settled, so the reservation was not confirmed. No real payment was taken in this demo.";
  }
}

export type GuestHoldFormValues = {
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  specialRequests: string;
};

export type GuestHoldFormState =
  | { status: "idle" }
  | {
      status: "error";
      message: string;
      fieldErrors?: Record<string, string>;
      values?: GuestHoldFormValues;
    };

export const initialGuestHoldFormState: GuestHoldFormState = { status: "idle" };

export type GuestLookupFormValues = {
  reference: string;
  email: string;
};

export type GuestLookupFormState =
  | { status: "idle" }
  | {
      status: "error";
      message?: string;
      fieldErrors?: Partial<Record<"reference" | "email", string>>;
      values?: GuestLookupFormValues;
    };

export const initialGuestLookupFormState: GuestLookupFormState = { status: "idle" };

export type GuestPaymentFormState =
  | { status: "idle" }
  | {
      status: "notice";
      kind: "failed" | "pending" | "exception" | "error" | "validation" | "info";
      message: string;
      nextAttemptToken: string;
      paymentStatus?: string;
      reservationStatus?: string;
    };

export const initialGuestPaymentFormState: GuestPaymentFormState = { status: "idle" };

export type GuestCancellationFormState =
  | { status: "idle" }
  | { status: "success"; message: string }
  | {
      status: "error";
      message: string;
      fieldErrors?: Partial<Record<"reason", string>>;
      values?: { reason: string };
    };

export const initialGuestCancellationFormState: GuestCancellationFormState = { status: "idle" };
