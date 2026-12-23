/**
 * Client-safe labels, tones and action-state types shared by the staff UI.
 * Domain rules stay in service modules; this file is presentation only.
 */

export type StaffActionState = {
  status: "idle" | "success" | "error";
  message?: string;
};

export const initialStaffActionState: StaffActionState = { status: "idle" };

type Tone = "sea" | "brass" | "terracotta" | "sage";

export function reservationStatusLabel(status: string): string {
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

export function reservationStatusTone(status: string): Tone {
  switch (status) {
    case "confirmed":
      return "sea";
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

export function sourceLabel(source: string): string {
  return source === "phone" ? "Phone" : "Online";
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

export function paymentStatusTone(status: string): Tone {
  switch (status) {
    case "succeeded":
      return "sage";
    case "pending":
      return "brass";
    case "failed":
    case "exception":
      return "terracotta";
    default:
      return "sea";
  }
}

export function cancellationStatusLabel(status: string): string {
  switch (status) {
    case "submitted":
      return "Pending review";
    case "approved":
      return "Approved";
    case "declined":
      return "Declined";
    default:
      return status;
  }
}

export function cancellationStatusTone(status: string): Tone {
  switch (status) {
    case "submitted":
      return "brass";
    case "approved":
      return "sage";
    case "declined":
      return "terracotta";
    default:
      return "sea";
  }
}

export function refundDecisionLabel(decision: string | null | undefined): string {
  switch (decision) {
    case "none":
      return "No refund";
    case "partial":
      return "Partial refund";
    case "full":
      return "Full refund";
    default:
      return "Not recorded";
  }
}

export function calendarCellLabel(kind: string): string {
  switch (kind) {
    case "available":
      return "Free";
    case "held":
      return "Hold";
    case "booked":
      return "Booked";
    case "in_house":
      return "In house";
    case "stayed":
      return "Stayed";
    case "blocked":
      return "Blocked";
    case "inactive":
      return "Inactive";
    default:
      return kind;
  }
}

export function auditActionLabel(action: string): string {
  return action
    .split(".")
    .map((part) => part.replace(/_/g, " "))
    .join(" · ");
}

export function shortReference(reference: string | null | undefined): string {
  return reference ?? "—";
}

export function parseOptionalInteger(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

export function staffNoticeMessage(code: string | null | undefined): string | null {
  switch (code) {
    case "created":
      return "Phone booking created and confirmed. No online deposit was collected.";
    case "updated":
      return "Reservation updated, repriced and room-night allocation replaced.";
    case "checked-in":
      return "Guest checked in. Room-night records remain in place.";
    case "checked-out":
      return "Guest checked out. History and room-night records are preserved.";
    case "cancelled":
      return "Reservation cancelled directly. Room-night occupancy was released and the refund decision was recorded only.";
    case "approved":
      return "Cancellation approved. Room-night occupancy was released and the refund decision was recorded only.";
    case "declined":
      return "Cancellation declined. The reservation, occupancy and payments were left untouched.";
    case "room-type-created":
      return "Room type created with its complete base rate matrix.";
    case "room-type-updated":
      return "Room type updated. Existing reservation snapshots were not changed.";
    case "room-created":
      return "Physical room added.";
    case "room-updated":
      return "Room updated. Existing reservations remain valid.";
    case "block-created":
      return "Room block created for the selected nights.";
    case "block-released":
      return "Room block released. Only block-owned nights were freed.";
    case "rates-updated":
      return "Base rate matrix updated. Existing reservation snapshots were not changed.";
    case "rate-rule-created":
      return "Date-range rate matrix created.";
    case "rate-rule-deleted":
      return "Rate rule deleted. Existing reservation night snapshots were preserved.";
    case "offer-created":
      return "Offer created. Only the single best eligible offer applies; offers never stack.";
    case "offer-updated":
      return "Offer updated. Existing reservation offer snapshots were not changed.";
    case "offer-deleted":
      return "Offer deleted. Historical reservation offer names remain in snapshots.";
    default:
      return null;
  }
}
