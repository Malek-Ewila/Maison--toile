import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "@/db";
import {
  auditLogs,
  cancellationRequests,
  payments,
  reservations,
  roomOccupancy,
} from "@/db/schema";
import { searchAvailability } from "@/modules/booking/availability";
import {
  reviewCancellationRequest,
  submitGuestCancellationRequest,
} from "@/modules/booking/cancellations";
import {
  BookingValidationError,
  CancellationAlreadyReviewedError,
  CancellationRequestDuplicateError,
  StaffAuthorizationError,
} from "@/modules/booking/errors";
import { createBookingHold } from "@/modules/booking/holds";
import { createDemoPaymentProvider } from "@/modules/payments/demo-provider";
import { processDepositPayment } from "@/modules/payments/deposit";
import {
  BASE_NOW,
  createBookingFixture,
  FUTURE_STAY,
  getSeedStaff,
  uniqueGuest,
  type BookingTestFixture,
  type FixtureOptions,
} from "./helpers/booking-fixture";

const fixtures: BookingTestFixture[] = [];

async function useFixture(options: FixtureOptions = {}): Promise<BookingTestFixture> {
  const fixture = await createBookingFixture(options);
  fixtures.push(fixture);
  return fixture;
}

afterEach(async () => {
  while (fixtures.length > 0) {
    const fixture = fixtures.pop();
    if (fixture) {
      await fixture.cleanup();
    }
  }
});

async function createConfirmedReservation(fixture: BookingTestFixture) {
  const hold = await createBookingHold(
    {
      roomTypeId: fixture.roomTypeId,
      checkInDate: FUTURE_STAY.checkInDate,
      checkOutDate: FUTURE_STAY.checkOutDate,
      guestCount: 1,
      ...uniqueGuest(),
    },
    { now: BASE_NOW },
  );
  const paidAt = new Date(BASE_NOW.getTime() + 60_000);
  const paymentOutcome = await processDepositPayment(
    { reservationId: hold.reservationId, idempotencyKey: `confirm-${hold.reservationId}` },
    { now: paidAt, provider: createDemoPaymentProvider("succeed") },
  );
  expect(paymentOutcome.reservationStatus).toBe("confirmed");
  return { hold, paymentOutcome, paidAt };
}

describe("cancellation requests", () => {
  it("records a guest request without releasing occupancy, the reservation or payments", async () => {
    const fixture = await useFixture({
      maxGuests: 1,
      baseRates: { 1: 100_000 },
    });
    const { hold, paymentOutcome } = await createConfirmedReservation(fixture);

    const submittedAt = new Date(BASE_NOW.getTime() + 2 * 60_000);
    const request = await submitGuestCancellationRequest(
      { reservationId: hold.reservationId, guestReason: "  Plans changed  " },
      { now: submittedAt },
    );
    expect(request.status).toBe("submitted");
    expect(request.reservationId).toBe(hold.reservationId);

    const [requestRow] = await db
      .select()
      .from(cancellationRequests)
      .where(eq(cancellationRequests.id, request.requestId));
    expect(requestRow).toMatchObject({
      reservationId: hold.reservationId,
      initiatedBy: "guest",
      guestReason: "Plans changed",
      status: "submitted",
      reviewedByUserId: null,
      reviewedAt: null,
      staffReason: null,
      refundDecision: null,
      refundAmountMinor: null,
      refundStatus: null,
    });

    const [reservation] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.id, hold.reservationId));
    expect(reservation.status).toBe("confirmed");
    expect(reservation.cancelledAt).toBeNull();
    expect(
      await db
        .select()
        .from(roomOccupancy)
        .where(eq(roomOccupancy.reservationId, hold.reservationId)),
    ).toHaveLength(3);
    const [payment] = await db
      .select()
      .from(payments)
      .where(eq(payments.id, paymentOutcome.paymentId));
    expect(payment.status).toBe("succeeded");

    const occupancyAvailability = await searchAvailability(
      {
        checkInDate: FUTURE_STAY.checkInDate,
        checkOutDate: FUTURE_STAY.checkOutDate,
        guestCount: 1,
      },
      { now: submittedAt },
    );
    const type = occupancyAvailability.roomTypes.find(
      (candidate) => candidate.roomType.id === fixture.roomTypeId,
    );
    expect(type?.availableRoomCount).toBe(0);

    await expect(
      submitGuestCancellationRequest(
        { reservationId: hold.reservationId, guestReason: "Again" },
        { now: submittedAt },
      ),
    ).rejects.toBeInstanceOf(CancellationRequestDuplicateError);
  });

  it("releases occupancy on staff approval, records the refund decision and never refunds automatically", async () => {
    const fixture = await useFixture({
      maxGuests: 1,
      baseRates: { 1: 100_000 },
    });
    const { receptionist } = await getSeedStaff();
    const { hold, paymentOutcome } = await createConfirmedReservation(fixture);
    const request = await submitGuestCancellationRequest(
      { reservationId: hold.reservationId, guestReason: "Travel plans changed" },
      { now: new Date(BASE_NOW.getTime() + 2 * 60_000) },
    );

    const paymentBefore = await db
      .select()
      .from(payments)
      .where(eq(payments.reservationId, hold.reservationId));
    expect(paymentBefore).toHaveLength(1);

    const reviewedAt = new Date(BASE_NOW.getTime() + 5 * 60_000);
    const approved = await reviewCancellationRequest(
      {
        requestId: request.requestId,
        reviewerUserId: receptionist.id,
        decision: "approve",
        staffReason: "Guest contacted reception",
        refundDecision: "partial",
        refundAmountMinor: 20_000,
      },
      { now: reviewedAt },
    );

    expect(approved).toMatchObject({
      requestId: request.requestId,
      reservationId: hold.reservationId,
      status: "approved",
      reservationStatus: "cancelled",
      reviewedByUserId: receptionist.id,
      staffReason: "Guest contacted reception",
      refundDecision: "partial",
      refundAmountMinor: 20_000,
      refundStatus: "recorded_not_processed",
    });

    const [requestRow] = await db
      .select()
      .from(cancellationRequests)
      .where(eq(cancellationRequests.id, request.requestId));
    expect(requestRow).toMatchObject({
      status: "approved",
      reviewedByUserId: receptionist.id,
      staffReason: "Guest contacted reception",
      refundDecision: "partial",
      refundAmountMinor: 20_000,
      refundStatus: "recorded_not_processed",
    });
    expect(requestRow.reviewedAt?.getTime()).toBe(reviewedAt.getTime());

    const [reservation] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.id, hold.reservationId));
    expect(reservation.status).toBe("cancelled");
    expect(reservation.cancelledAt?.getTime()).toBe(reviewedAt.getTime());
    expect(reservation.updatedByUserId).toBe(receptionist.id);

    expect(
      await db
        .select()
        .from(roomOccupancy)
        .where(eq(roomOccupancy.reservationId, hold.reservationId)),
    ).toHaveLength(0);

    const paymentAfter = await db
      .select()
      .from(payments)
      .where(eq(payments.reservationId, hold.reservationId));
    expect(paymentAfter).toEqual(paymentBefore);
    expect(paymentAfter[0].id).toBe(paymentOutcome.paymentId);
    expect(paymentAfter[0].status).toBe("succeeded");
    expect(paymentAfter[0].processedAt).not.toBeNull();

    const audits = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.reservationId, hold.reservationId));
    const approvalAudit = audits.find((row) => row.action === "cancellation.approved");
    expect(approvalAudit?.actorType).toBe("staff");
    expect(approvalAudit?.actorUserId).toBe(receptionist.id);
    expect(approvalAudit?.metadata).toMatchObject({
      refundDecision: "partial",
      refundAmountMinor: 20_000,
      refundStatus: "recorded_not_processed",
    });
    expect(audits.some((row) => row.action === "refund.processed")).toBe(false);

    const availability = await searchAvailability(
      {
        checkInDate: FUTURE_STAY.checkInDate,
        checkOutDate: FUTURE_STAY.checkOutDate,
        guestCount: 1,
      },
      { now: reviewedAt },
    );
    const type = availability.roomTypes.find(
      (candidate) => candidate.roomType.id === fixture.roomTypeId,
    );
    expect(type?.availableRoomCount).toBe(1);

    await expect(
      reviewCancellationRequest(
        {
          requestId: request.requestId,
          reviewerUserId: receptionist.id,
          decision: "decline",
          staffReason: "Too late",
        },
        { now: reviewedAt },
      ),
    ).rejects.toBeInstanceOf(CancellationAlreadyReviewedError);
  });

  it("preserves the reservation, occupancy and payments when staff rejects a request", async () => {
    const fixture = await useFixture({
      maxGuests: 1,
      baseRates: { 1: 100_000 },
    });
    const { admin } = await getSeedStaff();
    const { hold, paidAt } = await createConfirmedReservation(fixture);
    const request = await submitGuestCancellationRequest(
      { reservationId: hold.reservationId, guestReason: "No longer needed" },
      { now: new Date(BASE_NOW.getTime() + 2 * 60_000) },
    );
    const paymentBefore = await db
      .select()
      .from(payments)
      .where(eq(payments.reservationId, hold.reservationId));

    const reviewedAt = new Date(BASE_NOW.getTime() + 6 * 60_000);
    const declined = await reviewCancellationRequest(
      {
        requestId: request.requestId,
        reviewerUserId: admin.id,
        decision: "decline",
        staffReason: "Outside the cancellation terms",
      },
      { now: reviewedAt },
    );

    expect(declined).toMatchObject({
      status: "declined",
      reservationStatus: "confirmed",
      reviewedByUserId: admin.id,
      staffReason: "Outside the cancellation terms",
      refundDecision: null,
      refundAmountMinor: null,
      refundStatus: null,
    });

    const [requestRow] = await db
      .select()
      .from(cancellationRequests)
      .where(eq(cancellationRequests.id, request.requestId));
    expect(requestRow).toMatchObject({
      status: "declined",
      reviewedByUserId: admin.id,
      staffReason: "Outside the cancellation terms",
      refundDecision: null,
      refundAmountMinor: null,
      refundStatus: null,
    });
    expect(requestRow.reviewedAt?.getTime()).toBe(reviewedAt.getTime());

    const [reservation] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.id, hold.reservationId));
    expect(reservation.status).toBe("confirmed");
    expect(reservation.confirmedAt?.getTime()).toBe(paidAt.getTime());
    expect(reservation.cancelledAt).toBeNull();

    expect(
      await db
        .select()
        .from(roomOccupancy)
        .where(eq(roomOccupancy.reservationId, hold.reservationId)),
    ).toHaveLength(3);
    expect(
      await db.select().from(payments).where(eq(payments.reservationId, hold.reservationId)),
    ).toEqual(paymentBefore);

    const audits = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.reservationId, hold.reservationId));
    const declineAudit = audits.find((row) => row.action === "cancellation.declined");
    expect(declineAudit?.actorType).toBe("staff");
    expect(declineAudit?.actorUserId).toBe(admin.id);

    const availability = await searchAvailability(
      {
        checkInDate: FUTURE_STAY.checkInDate,
        checkOutDate: FUTURE_STAY.checkOutDate,
        guestCount: 1,
      },
      { now: reviewedAt },
    );
    const type = availability.roomTypes.find(
      (candidate) => candidate.roomType.id === fixture.roomTypeId,
    );
    expect(type?.availableRoomCount).toBe(0);
  });

  it("requires an active staff reviewer and valid refund recording", async () => {
    const fixture = await useFixture({
      maxGuests: 1,
      baseRates: { 1: 100_000 },
    });
    const { receptionist } = await getSeedStaff();
    const { hold } = await createConfirmedReservation(fixture);
    const request = await submitGuestCancellationRequest(
      { reservationId: hold.reservationId, guestReason: "Changed mind" },
      { now: new Date(BASE_NOW.getTime() + 2 * 60_000) },
    );
    const paymentBefore = await db
      .select()
      .from(payments)
      .where(eq(payments.reservationId, hold.reservationId));

    await expect(
      reviewCancellationRequest(
        {
          requestId: request.requestId,
          reviewerUserId: "missing-staff-user",
          decision: "approve",
          staffReason: "Approved",
          refundDecision: "none",
          refundAmountMinor: 0,
        },
        { now: new Date(BASE_NOW.getTime() + 3 * 60_000) },
      ),
    ).rejects.toBeInstanceOf(StaffAuthorizationError);

    await expect(
      reviewCancellationRequest(
        {
          requestId: request.requestId,
          reviewerUserId: receptionist.id,
          decision: "approve",
          staffReason: "Approved",
          refundDecision: "none",
          refundAmountMinor: 5000,
        },
        { now: new Date(BASE_NOW.getTime() + 3 * 60_000) },
      ),
    ).rejects.toBeInstanceOf(BookingValidationError);

    const [stillSubmitted] = await db
      .select({ status: cancellationRequests.status })
      .from(cancellationRequests)
      .where(eq(cancellationRequests.id, request.requestId));
    expect(stillSubmitted.status).toBe("submitted");

    const approvedNone = await reviewCancellationRequest(
      {
        requestId: request.requestId,
        reviewerUserId: receptionist.id,
        decision: "approve",
        staffReason: "Approved with no refund",
        refundDecision: "none",
        refundAmountMinor: 0,
      },
      { now: new Date(BASE_NOW.getTime() + 4 * 60_000) },
    );
    expect(approvedNone).toMatchObject({
      status: "approved",
      refundDecision: "none",
      refundAmountMinor: 0,
      refundStatus: "recorded_not_processed",
    });
    expect(
      await db.select().from(payments).where(eq(payments.reservationId, hold.reservationId)),
    ).toEqual(paymentBefore);
    expect(
      await db
        .select()
        .from(roomOccupancy)
        .where(eq(roomOccupancy.reservationId, hold.reservationId)),
    ).toHaveLength(0);
  });
});
