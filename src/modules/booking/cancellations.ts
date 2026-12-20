import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import type { DbExecutor } from "@/db/executor";
import {
  cancellationRequests,
  reservations,
  roomOccupancy,
  user,
  type RefundDecision,
} from "@/db/schema";
import { isStaffRole } from "@/lib/roles";
import { normalizeBookingTimestamp } from "./dates";
import {
  BookingValidationError,
  CancellationAlreadyReviewedError,
  CancellationRequestDuplicateError,
  CancellationRequestNotFoundError,
  ReservationNotCancellableError,
  ReservationNotFoundError,
  StaffAuthorizationError,
} from "./errors";
import { writeAuditLog } from "./audit";

export type SubmitCancellationRequestInput = {
  reservationId: string;
  guestReason: string;
};

export type SubmitCancellationRequestResult = {
  requestId: string;
  reservationId: string;
  status: "submitted";
  createdAt: Date;
};

/**
 * Guest cancellation request submission. This only records the request: it
 * must never change reservation status, payments or room-night occupancy.
 */
export async function submitGuestCancellationRequest(
  input: SubmitCancellationRequestInput,
  options: { now?: Date } = {},
): Promise<SubmitCancellationRequestResult> {
  const reservationId = input.reservationId?.trim();
  const guestReason = input.guestReason?.trim();
  if (!reservationId || reservationId.length > 36) {
    throw new BookingValidationError("A valid reservation id is required.");
  }
  if (!guestReason || guestReason.length > 4000) {
    throw new BookingValidationError(
      "A cancellation reason is required (up to 4000 characters).",
    );
  }

  const at = normalizeBookingTimestamp(options.now ?? new Date());

  return db.transaction(async (tx) => {
    const [reservation] = await tx
      .select({ id: reservations.id, status: reservations.status })
      .from(reservations)
      .where(eq(reservations.id, reservationId))
      .limit(1)
      .for("update");

    if (!reservation) {
      throw new ReservationNotFoundError();
    }
    if (reservation.status !== "pending_payment" && reservation.status !== "confirmed") {
      throw new ReservationNotCancellableError(
        "Only pending or confirmed reservations can request cancellation.",
      );
    }

    const [existing] = await tx
      .select({ id: cancellationRequests.id })
      .from(cancellationRequests)
      .where(
        and(
          eq(cancellationRequests.reservationId, reservationId),
          eq(cancellationRequests.status, "submitted"),
        ),
      )
      .limit(1);

    if (existing) {
      throw new CancellationRequestDuplicateError();
    }

    const requestId = crypto.randomUUID();
    await tx.insert(cancellationRequests).values({
      id: requestId,
      reservationId,
      initiatedBy: "guest",
      guestReason,
      status: "submitted",
      createdAt: at,
      updatedAt: at,
    });

    await writeAuditLog(tx, {
      actor: { type: "guest" },
      action: "cancellation.requested",
      entityType: "cancellation_request",
      entityId: requestId,
      reservationId,
      summary: "Guest requested cancellation; reservation and occupancy remain unchanged pending staff review.",
      metadata: { guestReason },
      at,
    });

    return {
      requestId,
      reservationId,
      status: "submitted",
      createdAt: at,
    };
  });
}

export type ReviewCancellationRequestInput =
  | {
      requestId: string;
      reviewerUserId: string;
      decision: "approve";
      staffReason: string;
      refundDecision: RefundDecision;
      refundAmountMinor: number;
    }
  | {
      requestId: string;
      reviewerUserId: string;
      decision: "decline";
      staffReason: string;
    };

export type ReviewCancellationRequestResult = {
  requestId: string;
  reservationId: string;
  status: "approved" | "declined";
  reservationStatus: string;
  reviewedByUserId: string;
  reviewedAt: Date;
  staffReason: string;
  refundDecision: RefundDecision | null;
  refundAmountMinor: number | null;
  refundStatus: "recorded_not_processed" | null;
};

async function loadActiveStaff(
  executor: DbExecutor,
  userId: string,
): Promise<{ id: string; role: string }> {
  const [staff] = await executor
    .select({ id: user.id, role: user.role, active: user.active })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);

  if (!staff || !staff.active || !isStaffRole(staff.role)) {
    throw new StaffAuthorizationError();
  }

  return staff;
}

/**
 * Staff review of a guest cancellation request.
 *
 * - Approve: cancels the reservation, releases room-night occupancy, records
 *   staff reason and refund decision. Refunds are recorded only
 *   (`recorded_not_processed`); payment rows are never modified.
 * - Decline: records the staff reason and leaves the reservation, occupancy
 *   and payments untouched.
 */
export async function reviewCancellationRequest(
  input: ReviewCancellationRequestInput,
  options: { now?: Date } = {},
): Promise<ReviewCancellationRequestResult> {
  const requestId = input.requestId?.trim();
  const reviewerUserId = input.reviewerUserId?.trim();
  const staffReason = input.staffReason?.trim();

  if (!requestId || requestId.length > 36) {
    throw new BookingValidationError("A valid cancellation request id is required.");
  }
  if (!reviewerUserId) {
    throw new StaffAuthorizationError();
  }
  if (!staffReason || staffReason.length > 4000) {
    throw new BookingValidationError("A staff reason is required.");
  }

  let refundDecision: RefundDecision | null = null;
  let refundAmountMinor: number | null = null;
  if (input.decision === "approve") {
    if (!["none", "partial", "full"].includes(input.refundDecision)) {
      throw new BookingValidationError("A refund decision is required to approve a cancellation.");
    }
    if (
      !Number.isInteger(input.refundAmountMinor) ||
      input.refundAmountMinor < 0
    ) {
      throw new BookingValidationError("Refund amount must be a non-negative integer in piastres.");
    }
    if (input.refundDecision === "none" && input.refundAmountMinor !== 0) {
      throw new BookingValidationError("A refund decision of none requires a zero refund amount.");
    }
    if (input.refundDecision !== "none" && input.refundAmountMinor <= 0) {
      throw new BookingValidationError(
        "Partial or full refund decisions require a positive refund amount.",
      );
    }
    refundDecision = input.refundDecision;
    refundAmountMinor = input.refundAmountMinor;
  }

  const at = normalizeBookingTimestamp(options.now ?? new Date());

  return db.transaction(async (tx) => {
    const [requestRef] = await tx
      .select({ reservationId: cancellationRequests.reservationId })
      .from(cancellationRequests)
      .where(eq(cancellationRequests.id, requestId))
      .limit(1);

    if (!requestRef) {
      throw new CancellationRequestNotFoundError();
    }

    // Lock order: reservation first, then cancellation request. This matches
    // expiry/payment/cancellation operations that all mutate occupancy.
    const [reservation] = await tx
      .select()
      .from(reservations)
      .where(eq(reservations.id, requestRef.reservationId))
      .limit(1)
      .for("update");

    if (!reservation) {
      throw new ReservationNotFoundError();
    }

    const [request] = await tx
      .select()
      .from(cancellationRequests)
      .where(eq(cancellationRequests.id, requestId))
      .limit(1)
      .for("update");

    if (!request) {
      throw new CancellationRequestNotFoundError();
    }
    if (request.status !== "submitted") {
      throw new CancellationAlreadyReviewedError();
    }

    const reviewer = await loadActiveStaff(tx, reviewerUserId);

    if (input.decision === "decline") {
      await tx
        .update(cancellationRequests)
        .set({
          status: "declined",
          reviewedByUserId: reviewer.id,
          reviewedAt: at,
          staffReason,
          refundDecision: null,
          refundAmountMinor: null,
          refundStatus: null,
          updatedAt: at,
        })
        .where(eq(cancellationRequests.id, requestId));

      await writeAuditLog(tx, {
        actor: { type: "staff", userId: reviewer.id },
        action: "cancellation.declined",
        entityType: "cancellation_request",
        entityId: requestId,
        reservationId: reservation.id,
        summary: "Cancellation request declined; reservation and room-night occupancy preserved.",
        metadata: { staffReason },
        at,
      });

      return {
        requestId,
        reservationId: reservation.id,
        status: "declined",
        reservationStatus: reservation.status,
        reviewedByUserId: reviewer.id,
        reviewedAt: at,
        staffReason,
        refundDecision: null,
        refundAmountMinor: null,
        refundStatus: null,
      };
    }

    if (reservation.status !== "pending_payment" && reservation.status !== "confirmed") {
      throw new ReservationNotCancellableError(
        "Only pending or confirmed reservations can be cancelled.",
      );
    }

    const finalRefundDecision = refundDecision as RefundDecision;
    const finalRefundAmount = refundAmountMinor as number;

    await tx
      .update(cancellationRequests)
      .set({
        status: "approved",
        reviewedByUserId: reviewer.id,
        reviewedAt: at,
        staffReason,
        refundDecision: finalRefundDecision,
        refundAmountMinor: finalRefundAmount,
        refundStatus: "recorded_not_processed",
        updatedAt: at,
      })
      .where(eq(cancellationRequests.id, requestId));

    await tx
      .update(reservations)
      .set({
        status: "cancelled",
        cancelledAt: at,
        updatedByUserId: reviewer.id,
        updatedAt: at,
      })
      .where(eq(reservations.id, reservation.id));

    await tx.delete(roomOccupancy).where(eq(roomOccupancy.reservationId, reservation.id));

    // Deliberately do not touch payments: refunds are recorded only and are
    // never processed automatically by this service.
    await writeAuditLog(tx, {
      actor: { type: "staff", userId: reviewer.id },
      action: "cancellation.approved",
      entityType: "cancellation_request",
      entityId: requestId,
      reservationId: reservation.id,
      summary: "Cancellation approved; room-night occupancy released and refund decision recorded.",
      metadata: {
        staffReason,
        refundDecision: finalRefundDecision,
        refundAmountMinor: finalRefundAmount,
        refundStatus: "recorded_not_processed",
      },
      at,
    });

    return {
      requestId,
      reservationId: reservation.id,
      status: "approved",
      reservationStatus: "cancelled",
      reviewedByUserId: reviewer.id,
      reviewedAt: at,
      staffReason,
      refundDecision: finalRefundDecision,
      refundAmountMinor: finalRefundAmount,
      refundStatus: "recorded_not_processed",
    };
  });
}
