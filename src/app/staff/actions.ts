"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { parseEgpToMinor } from "@/lib/money";
import { requireStaff } from "@/lib/staff-session";
import {
  cancelReservationByStaff,
  reviewCancellationRequest,
} from "@/modules/booking/cancellations";
import {
  BookingError,
  BookingValidationError,
  StaffAuthorizationError,
} from "@/modules/booking/errors";
import {
  checkInReservation,
  checkOutReservation,
  createPhoneBooking,
  modifyReservation,
} from "@/modules/booking/staff-bookings";
import { initialStaffActionState, type StaffActionState } from "@/modules/staff/presentation";

function readFormString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function failed(error: unknown, fallback: string): StaffActionState {
  if (error instanceof BookingError) {
    return { status: "error", message: error.message };
  }
  console.error("Staff action failed", error);
  return { status: "error", message: fallback };
}

const phoneBookingFormSchema = z.object({
  roomTypeId: z.string().trim().min(1, "Choose a room type.").max(36),
  roomId: z.string().trim().max(36).optional().transform((value) => value || null),
  checkInDate: z.string().trim().min(1, "Choose a check-in date."),
  checkOutDate: z.string().trim().min(1, "Choose a check-out date."),
  guestCount: z
    .string()
    .trim()
    .regex(/^\d+$/, "Guests must be a whole number.")
    .transform((value) => Number(value)),
  guestName: z.string().trim().min(1, "Enter the lead guest's full name.").max(200),
  guestEmail: z.string().trim().max(254),
  guestPhone: z.string().trim().min(5, "Enter a phone number.").max(32),
  specialRequests: z.string().max(4000),
});

function parseBookingForm(formData: FormData) {
  const parsed = phoneBookingFormSchema.safeParse({
    roomTypeId: readFormString(formData, "roomTypeId"),
    roomId: readFormString(formData, "roomId"),
    checkInDate: readFormString(formData, "checkInDate"),
    checkOutDate: readFormString(formData, "checkOutDate"),
    guestCount: readFormString(formData, "guestCount"),
    guestName: readFormString(formData, "guestName"),
    guestEmail: readFormString(formData, "guestEmail"),
    guestPhone: readFormString(formData, "guestPhone"),
    specialRequests: readFormString(formData, "specialRequests"),
  });
  if (!parsed.success) {
    throw new BookingValidationError(
      parsed.error.issues.map((issue) => issue.message).join(" "),
    );
  }
  return parsed.data;
}

export async function createPhoneBookingAction(
  _previousState: StaffActionState = initialStaffActionState,
  formData: FormData,
): Promise<StaffActionState> {
  void _previousState;
  const { user } = await requireStaff();

  let booking;
  try {
    const parsed = parseBookingForm(formData);
    booking = await createPhoneBooking({
      ...parsed,
      guestEmail: parsed.guestEmail || "",
      specialRequests: parsed.specialRequests || null,
      actorUserId: user.id,
    });
  } catch (error) {
    return failed(error, "Could not create the phone booking just now. Please try again.");
  }

  revalidatePath("/staff", "layout");
  redirect(`/staff/bookings/${booking.reservationId}?notice=created`);
}

export async function modifyReservationAction(
  _previousState: StaffActionState = initialStaffActionState,
  formData: FormData,
): Promise<StaffActionState> {
  void _previousState;
  const { user } = await requireStaff();
  const reservationId = readFormString(formData, "reservationId").trim();
  if (!reservationId || reservationId.length > 36) {
    return { status: "error", message: "A valid reservation id is required." };
  }

  try {
    const parsed = parseBookingForm(formData);
    await modifyReservation({
      ...parsed,
      reservationId,
      guestEmail: parsed.guestEmail || "",
      specialRequests: parsed.specialRequests || null,
      actorUserId: user.id,
    });
  } catch (error) {
    return failed(error, "Could not modify the reservation just now. Nothing was changed.");
  }

  revalidatePath("/staff", "layout");
  redirect(`/staff/bookings/${reservationId}?notice=updated`);
}

async function transitionAction(
  formData: FormData,
  kind: "checked-in" | "checked-out",
): Promise<StaffActionState> {
  const { user } = await requireStaff();
  const reservationId = readFormString(formData, "reservationId").trim();
  if (!reservationId || reservationId.length > 36) {
    return { status: "error", message: "A valid reservation id is required." };
  }

  try {
    if (kind === "checked-in") {
      await checkInReservation({ reservationId, actorUserId: user.id });
    } else {
      await checkOutReservation({ reservationId, actorUserId: user.id });
    }
  } catch (error) {
    if (error instanceof StaffAuthorizationError) {
      return failed(error, "Your staff session is no longer valid.");
    }
    return failed(error, "Could not update the reservation status just now.");
  }

  revalidatePath("/staff", "layout");
  redirect(`/staff/bookings/${reservationId}?notice=${kind}`);
}

export async function checkInAction(
  _previousState: StaffActionState = initialStaffActionState,
  formData: FormData,
): Promise<StaffActionState> {
  void _previousState;
  return transitionAction(formData, "checked-in");
}

export async function checkOutAction(
  _previousState: StaffActionState = initialStaffActionState,
  formData: FormData,
): Promise<StaffActionState> {
  void _previousState;
  return transitionAction(formData, "checked-out");
}

function parseRefundDecision(formData: FormData, required: boolean) {
  const decision = readFormString(formData, "refundDecision");
  if (!required && decision === "") {
    return null;
  }
  if (decision !== "none" && decision !== "partial" && decision !== "full") {
    throw new BookingValidationError("Choose a refund decision.");
  }
  const rawAmount = readFormString(formData, "refundAmount");
  if (decision === "none") {
    return { decision, amountMinor: 0 } as const;
  }
  const amountMinor = rawAmount.trim() === "" ? null : parseEgpToMinor(rawAmount);
  if (amountMinor === null || amountMinor <= 0) {
    throw new BookingValidationError(
      "Enter a positive refund amount in EGP for a partial or full refund.",
    );
  }
  return { decision, amountMinor } as const;
}

export async function reviewCancellationAction(
  _previousState: StaffActionState = initialStaffActionState,
  formData: FormData,
): Promise<StaffActionState> {
  void _previousState;
  const { user } = await requireStaff();
  const requestId = readFormString(formData, "requestId").trim();
  const decision = readFormString(formData, "decision");
  const staffReason = readFormString(formData, "staffReason");
  if (!requestId || requestId.length > 36) {
    return { status: "error", message: "A valid cancellation request id is required." };
  }
  if (decision !== "approve" && decision !== "decline") {
    return { status: "error", message: "Choose whether to approve or decline this request." };
  }

  try {
    if (decision === "approve") {
      const refund = parseRefundDecision(formData, true);
      if (!refund) {
        return { status: "error", message: "Choose a refund decision." };
      }
      await reviewCancellationRequest({
        requestId,
        reviewerUserId: user.id,
        decision: "approve",
        staffReason,
        refundDecision: refund.decision,
        refundAmountMinor: refund.amountMinor,
      });
    } else {
      await reviewCancellationRequest({
        requestId,
        reviewerUserId: user.id,
        decision: "decline",
        staffReason,
      });
    }
  } catch (error) {
    return failed(error, "Could not review the cancellation request just now.");
  }

  revalidatePath("/staff", "layout");
  redirect(`/staff/cancellations?notice=${decision === "approve" ? "approved" : "declined"}`);
}

export async function directCancelAction(
  _previousState: StaffActionState = initialStaffActionState,
  formData: FormData,
): Promise<StaffActionState> {
  void _previousState;
  const { user } = await requireStaff();
  const reservationId = readFormString(formData, "reservationId").trim();
  const staffReason = readFormString(formData, "staffReason");
  if (!reservationId || reservationId.length > 36) {
    return { status: "error", message: "A valid reservation id is required." };
  }

  try {
    const refund = parseRefundDecision(formData, true);
    if (!refund) {
      return { status: "error", message: "Choose a refund decision." };
    }
    await cancelReservationByStaff({
      reservationId,
      actorUserId: user.id,
      staffReason,
      refundDecision: refund.decision,
      refundAmountMinor: refund.amountMinor,
    });
  } catch (error) {
    return failed(error, "Could not cancel the reservation just now.");
  }

  revalidatePath("/staff", "layout");
  redirect(`/staff/bookings/${reservationId}?notice=cancelled`);
}
