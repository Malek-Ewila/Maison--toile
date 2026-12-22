"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  BookingError,
  BookingSettingsError,
  BookingValidationError,
  CancellationRequestDuplicateError,
  ReservationNotCancellableError,
  ReservationNotFoundError,
  RoomTypeNotFoundError,
} from "@/modules/booking/errors";
import {
  createGuestBookingHold,
  loadGuestBookingView,
  lookupGuestBookingByReferenceAndEmail,
} from "@/modules/booking/guest-flow";
import {
  guestPaymentNoticeMessage,
  type GuestCancellationFormState,
  type GuestHoldFormState,
  type GuestLookupFormState,
  type GuestPaymentFormState,
  classifyGuestPaymentOutcome,
} from "@/modules/booking/guest-flow-shared";
import {
  guestCancellationReasonSchema,
  guestPaymentAttemptTokenSchema,
  guestPaymentScenarioSchema,
  parseGuestHoldFormInput,
  parseGuestLookupFormInput,
  readFormString,
} from "@/modules/booking/guest-validation";
import { submitGuestCancellationRequest } from "@/modules/booking/cancellations";
import {
  isValidReservationReference,
  normalizeReservationReference,
} from "@/modules/booking/reference";
import { processGuestDemoPayment } from "@/modules/payments/guest-checkout";
import type { DepositPaymentOutcome } from "@/modules/payments/deposit";
import {
  grantGuestAccess,
  readGuestAccessGrant,
} from "@/lib/guest-access";
import { isGuestGrantForBooking } from "@/modules/guest-access/token";

function bookingPath(reference: string): string {
  return `/booking/${encodeURIComponent(reference)}`;
}

function confirmationPath(reference: string): string {
  return `${bookingPath(reference)}/confirmation`;
}

export async function createHoldAction(
  _previousState: GuestHoldFormState,
  formData: FormData,
): Promise<GuestHoldFormState> {
  const parsed = parseGuestHoldFormInput({
    roomSlug: readFormString(formData, "roomSlug"),
    checkIn: readFormString(formData, "checkIn"),
    checkOut: readFormString(formData, "checkOut"),
    guests: readFormString(formData, "guests"),
    guestName: readFormString(formData, "guestName"),
    guestEmail: readFormString(formData, "guestEmail"),
    guestPhone: readFormString(formData, "guestPhone"),
    specialRequests: readFormString(formData, "specialRequests"),
  });

  if (!parsed.ok) {
    return {
      status: "error",
      message: parsed.message,
      fieldErrors: parsed.fieldErrors,
      values: parsed.values,
    };
  }

  let hold;
  try {
    hold = await createGuestBookingHold(parsed.data);
  } catch (error) {
    if (error instanceof RoomTypeNotFoundError) {
      return {
        status: "error",
        message: "This room type is no longer available to book. Please choose another room.",
        values: {
          guestName: parsed.data.guestName,
          guestEmail: parsed.data.guestEmail,
          guestPhone: parsed.data.guestPhone,
          specialRequests: parsed.data.specialRequests ?? "",
        },
      };
    }
    if (error instanceof BookingError) {
      return {
        status: "error",
        message:
          error instanceof BookingSettingsError
            ? "Online booking is temporarily unavailable. Please try again shortly."
            : error.message,
        values: {
          guestName: parsed.data.guestName,
          guestEmail: parsed.data.guestEmail,
          guestPhone: parsed.data.guestPhone,
          specialRequests: parsed.data.specialRequests ?? "",
        },
      };
    }
    console.error("createHoldAction failed", error);
    return {
      status: "error",
      message: "We could not create your hold just now. Please try again.",
      values: {
        guestName: parsed.data.guestName,
        guestEmail: parsed.data.guestEmail,
        guestPhone: parsed.data.guestPhone,
        specialRequests: parsed.data.specialRequests ?? "",
      },
    };
  }

  await grantGuestAccess({
    reservationId: hold.reservationId,
    reference: hold.reference,
  });
  redirect(bookingPath(hold.reference));
}

export async function lookupBookingAction(
  _previousState: GuestLookupFormState,
  formData: FormData,
): Promise<GuestLookupFormState> {
  const parsed = parseGuestLookupFormInput({
    reference: readFormString(formData, "reference"),
    email: readFormString(formData, "email"),
  });

  if (!parsed.ok) {
    return {
      status: "error",
      message: parsed.message,
      fieldErrors: parsed.fieldErrors,
      values: parsed.values,
    };
  }

  let match: { reservationId: string; reference: string } | null;
  try {
    match = await lookupGuestBookingByReferenceAndEmail(parsed.data);
  } catch (error) {
    console.error("lookupBookingAction failed", error);
    return {
      status: "error",
      message: "We could not check that booking just now. Please try again.",
      values: { reference: parsed.data.reference, email: parsed.data.email },
    };
  }

  if (!match) {
    return {
      status: "error",
      message:
        "We couldn't find a reservation matching that reference and email. Check both and try again.",
      values: { reference: parsed.data.reference, email: parsed.data.email },
    };
  }

  await grantGuestAccess(match);
  redirect(bookingPath(match.reference));
}

export async function submitDemoPaymentAction(
  _previousState: GuestPaymentFormState,
  formData: FormData,
): Promise<GuestPaymentFormState> {
  const nextAttemptToken = randomUUID();
  const reference = normalizeReservationReference(readFormString(formData, "reference"));

  if (!isValidReservationReference(reference)) {
    return {
      status: "notice",
      kind: "error",
      message: "This booking link is not valid. Please look up your booking again.",
      nextAttemptToken,
    };
  }

  const grant = await readGuestAccessGrant();
  const booking = await loadGuestBookingView(reference);
  if (!booking || !isGuestGrantForBooking(grant, booking)) {
    return {
      status: "notice",
      kind: "error",
      message:
        "Your booking session could not be verified. Please look up your booking with your reference and email to continue.",
      nextAttemptToken,
    };
  }

  if (booking.status === "confirmed") {
    revalidatePath(bookingPath(booking.reference));
    redirect(confirmationPath(booking.reference));
  }

  if (booking.status !== "pending_payment") {
    revalidatePath(bookingPath(booking.reference));
    const message =
      booking.status === "expired"
        ? "This hold has expired and the room was released. Start a new booking to check availability again. No payment was taken."
        : booking.status === "cancelled"
          ? "This reservation has been cancelled, so no payment can be taken."
          : "This reservation is no longer awaiting payment.";
    return {
      status: "notice",
      kind: "exception",
      message,
      nextAttemptToken,
      reservationStatus: booking.status,
    };
  }

  const scenarioParsed = guestPaymentScenarioSchema.safeParse(
    readFormString(formData, "scenario"),
  );
  if (!scenarioParsed.success) {
    return {
      status: "notice",
      kind: "validation",
      message:
        scenarioParsed.error.issues[0]?.message ?? "Choose a demo payment outcome.",
      nextAttemptToken,
    };
  }

  const attemptTokenParsed = guestPaymentAttemptTokenSchema.safeParse(
    readFormString(formData, "attemptToken"),
  );
  if (!attemptTokenParsed.success) {
    return {
      status: "notice",
      kind: "validation",
      message:
        attemptTokenParsed.error.issues[0]?.message ??
        "Refresh the page and try the demo payment again.",
      nextAttemptToken,
    };
  }

  let outcome: DepositPaymentOutcome;
  try {
    outcome = await processGuestDemoPayment({
      reservationId: booking.reservationId,
      scenario: scenarioParsed.data,
      attemptToken: attemptTokenParsed.data,
    });
  } catch (error) {
    if (error instanceof BookingValidationError) {
      return {
        status: "notice",
        kind: "validation",
        message: error.message,
        nextAttemptToken,
      };
    }
    if (error instanceof BookingSettingsError) {
      return {
        status: "notice",
        kind: "error",
        message: "Online payment is temporarily unavailable. Please try again shortly.",
        nextAttemptToken,
      };
    }
    if (error instanceof ReservationNotFoundError) {
      return {
        status: "notice",
        kind: "error",
        message: "This reservation could not be found. Please look it up again.",
        nextAttemptToken,
      };
    }
    console.error("submitDemoPaymentAction failed", error);
    return {
      status: "notice",
      kind: "error",
      message: "We could not process the demo payment just now. Please try again.",
      nextAttemptToken,
    };
  }

  const outcomeClass = classifyGuestPaymentOutcome(outcome);

  if (outcomeClass === "confirmed") {
    revalidatePath(bookingPath(booking.reference));
    revalidatePath(confirmationPath(booking.reference));
    redirect(confirmationPath(booking.reference));
  }

  revalidatePath(bookingPath(booking.reference));
  const kind =
    outcomeClass === "pending"
      ? "pending"
      : outcomeClass === "failed"
        ? "failed"
        : outcomeClass === "provider_error"
          ? "error"
          : "exception";

  return {
    status: "notice",
    kind,
    message: guestPaymentNoticeMessage(outcomeClass, outcome.failureReason),
    nextAttemptToken,
    paymentStatus: outcome.paymentStatus,
    reservationStatus: outcome.reservationStatus,
  };
}

export async function submitCancellationRequestAction(
  _previousState: GuestCancellationFormState,
  formData: FormData,
): Promise<GuestCancellationFormState> {
  const reference = normalizeReservationReference(readFormString(formData, "reference"));
  const rawReason = readFormString(formData, "reason");

  if (!isValidReservationReference(reference)) {
    return {
      status: "error",
      message: "This booking link is not valid. Please look up your booking again.",
      values: { reason: rawReason },
    };
  }

  const reasonParsed = guestCancellationReasonSchema.safeParse(rawReason);
  if (!reasonParsed.success) {
    return {
      status: "error",
      message: "Please give a reason for your cancellation request.",
      fieldErrors: {
        reason: reasonParsed.error.issues[0]?.message ?? "A cancellation reason is required.",
      },
      values: { reason: rawReason },
    };
  }

  const grant = await readGuestAccessGrant();
  const booking = await loadGuestBookingView(reference);
  if (!booking || !isGuestGrantForBooking(grant, booking)) {
    return {
      status: "error",
      message:
        "Your booking session could not be verified. Please look up your booking with your reference and email to continue.",
      values: { reason: rawReason },
    };
  }

  try {
    await submitGuestCancellationRequest({
      reservationId: booking.reservationId,
      guestReason: reasonParsed.data,
    });
  } catch (error) {
    if (error instanceof CancellationRequestDuplicateError) {
      revalidatePath(bookingPath(booking.reference));
      revalidatePath(confirmationPath(booking.reference));
      return {
        status: "error",
        message: error.message,
        values: { reason: rawReason },
      };
    }
    if (error instanceof ReservationNotCancellableError) {
      revalidatePath(bookingPath(booking.reference));
      revalidatePath(confirmationPath(booking.reference));
      return {
        status: "error",
        message: error.message,
        values: { reason: rawReason },
      };
    }
    if (error instanceof BookingValidationError) {
      return {
        status: "error",
        message: error.message,
        values: { reason: rawReason },
      };
    }
    if (error instanceof ReservationNotFoundError) {
      return {
        status: "error",
        message: "This reservation could not be found. Please look it up again.",
        values: { reason: rawReason },
      };
    }
    console.error("submitCancellationRequestAction failed", error);
    return {
      status: "error",
      message: "We could not submit your cancellation request just now. Please try again.",
      values: { reason: rawReason },
    };
  }

  revalidatePath(bookingPath(booking.reference));
  revalidatePath(confirmationPath(booking.reference));
  return {
    status: "success",
    message:
      "Cancellation request submitted. Your reservation and room-night hold are unchanged, and no refund has been processed. The front desk will review your request.",
  };
}
