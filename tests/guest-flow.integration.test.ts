import { and, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "@/db";
import {
  payments,
  reservationNights,
  reservations,
  roomOccupancy,
  roomTypeBaseRates,
} from "@/db/schema";
import { submitGuestCancellationRequest } from "@/modules/booking/cancellations";
import {
  BookingValidationError,
  CancellationRequestDuplicateError,
  RoomTypeNotFoundError,
} from "@/modules/booking/errors";
import {
  createGuestBookingHold,
  loadGuestBookingView,
  lookupGuestBookingByReferenceAndEmail,
} from "@/modules/booking/guest-flow";
import { isValidReservationReference } from "@/modules/booking/reference";
import {
  createGuestAccessToken,
  isGuestGrantForBooking,
  verifyGuestAccessToken,
} from "@/modules/guest-access/token";
import { processGuestDemoPayment } from "@/modules/payments/guest-checkout";
import {
  BASE_NOW,
  createBookingFixture,
  FUTURE_STAY,
  HOLD_MS,
  uniqueGuest,
  type BookingTestFixture,
  type FixtureOptions,
} from "./helpers/booking-fixture";

const fixtures: BookingTestFixture[] = [];
const TOKEN_SECRET = "integration-guest-access-secret-0123456789abcdef";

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

async function createGuestHold(
  fixture: BookingTestFixture,
  options: {
    guestCount?: number;
    guest?: ReturnType<typeof uniqueGuest>;
    now?: Date;
  } = {},
) {
  const guest = options.guest ?? uniqueGuest();
  return createGuestBookingHold(
    {
      roomSlug: fixture.roomTypeSlug,
      checkInDate: FUTURE_STAY.checkInDate,
      checkOutDate: FUTURE_STAY.checkOutDate,
      guestCount: options.guestCount ?? 1,
      guestName: guest.guestName,
      guestEmail: guest.guestEmail,
      guestPhone: guest.guestPhone,
      specialRequests: guest.specialRequests,
    },
    { now: options.now ?? BASE_NOW },
  );
}

describe("Day 4 guest booking flow", () => {
  it("creates a hold from guest details and serves a verified snapshot, lookup and access grant", async () => {
    const fixture = await useFixture({
      baseRates: { 1: 100_000, 2: 160_000 },
    });
    const guest = {
      guestName: "  Laila Mansour  ",
      guestEmail: `  Guest-${fixture.suffix}@Example.TEST `,
      guestPhone: "+20 100 000 0000",
      specialRequests: "  High floor please  ",
    };
    const normalizedEmail = `guest-${fixture.suffix}@example.test`;

    const hold = await createGuestHold(fixture, {
      guestCount: 2,
      guest,
    });

    expect(isValidReservationReference(hold.reference)).toBe(true);
    expect(hold.holdExpiresAt.getTime()).toBe(BASE_NOW.getTime() + HOLD_MS);

    const view = await loadGuestBookingView(hold.reference.toLowerCase(), {
      now: new Date(BASE_NOW.getTime() + 1_000),
    });

    expect(view).not.toBeNull();
    if (!view) {
      return;
    }
    expect(view).toMatchObject({
      reservationId: hold.reservationId,
      reference: hold.reference,
      status: "pending_payment",
      roomTypeSlug: fixture.roomTypeSlug,
      roomTypeName: `Test Room Type ${fixture.suffix}`,
      roomLabel: fixture.rooms[0].label,
      guestName: "Laila Mansour",
      guestEmail: normalizedEmail,
      guestPhone: "+20 100 000 0000",
      guestCount: 2,
      checkInDate: FUTURE_STAY.checkInDate,
      checkOutDate: FUTURE_STAY.checkOutDate,
      specialRequests: "High floor please",
      subtotalMinor: 480_000,
      discountMinor: 0,
      feesMinor: 0,
      totalMinor: 480_000,
      depositRatePercent: "25.00",
      depositDueMinor: 120_000,
      offerName: null,
      confirmedAt: null,
      cancelledAt: null,
      latestPayment: null,
      latestCancellation: null,
      hasSubmittedCancellation: false,
    });
    expect(view.holdExpiresAt?.getTime()).toBe(hold.holdExpiresAt.getTime());
    expect(view.cancellationPolicyText).toMatch(/Submitting a cancellation request/);
    expect(view.nights).toHaveLength(3);
    for (const night of view.nights) {
      expect(night).toMatchObject({
        guestCount: 2,
        baseRateMinor: 160_000,
        discountMinor: 0,
        netRateMinor: 160_000,
      });
    }

    // The view is a snapshot: later catalogue repricing never rewrites it.
    await db
      .update(roomTypeBaseRates)
      .set({ nightlyRateMinor: 999_000 })
      .where(
        and(
          eq(roomTypeBaseRates.roomTypeId, fixture.roomTypeId),
          eq(roomTypeBaseRates.guestCount, 2),
        ),
      );
    const afterReprice = await loadGuestBookingView(hold.reference, {
      now: new Date(BASE_NOW.getTime() + 2_000),
    });
    expect(afterReprice?.subtotalMinor).toBe(480_000);
    expect(afterReprice?.totalMinor).toBe(480_000);
    expect(afterReprice?.nights.map((night) => night.netRateMinor)).toEqual([
      160_000, 160_000, 160_000,
    ]);

    // Lookup requires both the normalized reference and matching email.
    const match = await lookupGuestBookingByReferenceAndEmail({
      reference: `  ${hold.reference.toLowerCase()}  `,
      email: `  Guest-${fixture.suffix}@Example.TEST  `,
    });
    expect(match).toEqual({
      reservationId: hold.reservationId,
      reference: hold.reference,
    });

    expect(
      await lookupGuestBookingByReferenceAndEmail({
        reference: hold.reference,
        email: "someone-else@example.test",
      }),
    ).toBeNull();

    const alteredReference = `${hold.reference.slice(0, -1)}${
      hold.reference.endsWith("A") ? "B" : "A"
    }`;
    expect(
      await lookupGuestBookingByReferenceAndEmail({
        reference: alteredReference,
        email: normalizedEmail,
      }),
    ).toBeNull();

    expect(
      await lookupGuestBookingByReferenceAndEmail({
        reference: "ME-0000-0000-0000",
        email: "not-an-email",
      }),
    ).toBeNull();

    const token = createGuestAccessToken(match!, {
      secret: TOKEN_SECRET,
      now: BASE_NOW,
    });
    const grant = verifyGuestAccessToken(token, {
      secret: TOKEN_SECRET,
      now: BASE_NOW,
    });
    expect(grant).not.toBeNull();
    expect(isGuestGrantForBooking(grant, view)).toBe(true);
    expect(
      isGuestGrantForBooking(grant, {
        reservationId: "another-reservation",
        reference: view.reference,
      }),
    ).toBe(false);
  });

  it("lazily expires a due hold when the guest booking view loads it", async () => {
    const fixture = await useFixture();
    const hold = await createGuestHold(fixture);

    const beforeDeadline = await loadGuestBookingView(hold.reference, {
      now: new Date(BASE_NOW.getTime() + HOLD_MS - 1),
    });
    expect(beforeDeadline?.status).toBe("pending_payment");
    expect(
      await db
        .select()
        .from(roomOccupancy)
        .where(eq(roomOccupancy.reservationId, hold.reservationId)),
    ).toHaveLength(3);

    const atDeadline = await loadGuestBookingView(hold.reference, {
      now: new Date(BASE_NOW.getTime() + HOLD_MS),
    });
    expect(atDeadline?.status).toBe("expired");
    expect(atDeadline?.holdExpiresAt?.getTime()).toBe(hold.holdExpiresAt.getTime());

    const [reservation] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.id, hold.reservationId));
    expect(reservation.status).toBe("expired");
    expect(reservation.confirmedAt).toBeNull();
    expect(
      await db
        .select()
        .from(roomOccupancy)
        .where(eq(roomOccupancy.reservationId, hold.reservationId)),
    ).toHaveLength(0);
  });

  it("routes demo checkout outcomes through the kernel and confirms only on a settled success", async () => {
    const fixture = await useFixture({ maxGuests: 1, baseRates: { 1: 100_000 } });
    const hold = await createGuestHold(fixture);

    const failed = await processGuestDemoPayment(
      {
        reservationId: hold.reservationId,
        scenario: "fail",
        attemptToken: "attempt-fail-0001",
      },
      { now: new Date(BASE_NOW.getTime() + 10_000) },
    );
    expect(failed).toMatchObject({
      paymentStatus: "failed",
      reservationStatus: "pending_payment",
      failureReason: "Demo payment was declined.",
    });

    // Replaying the same attempt token is idempotent and cannot flip the outcome.
    const replayed = await processGuestDemoPayment(
      {
        reservationId: hold.reservationId,
        scenario: "succeed",
        attemptToken: "attempt-fail-0001",
      },
      { now: new Date(BASE_NOW.getTime() + 20_000) },
    );
    expect(replayed).toMatchObject({
      paymentId: failed.paymentId,
      paymentStatus: "failed",
      reservationStatus: "pending_payment",
    });
    expect(
      await db
        .select()
        .from(payments)
        .where(eq(payments.reservationId, hold.reservationId)),
    ).toHaveLength(1);

    const pending = await processGuestDemoPayment(
      {
        reservationId: hold.reservationId,
        scenario: "pending",
        attemptToken: "attempt-pend-0002",
      },
      { now: new Date(BASE_NOW.getTime() + 30_000) },
    );
    expect(pending).toMatchObject({
      paymentStatus: "pending",
      reservationStatus: "pending_payment",
    });

    const providerError = await processGuestDemoPayment(
      {
        reservationId: hold.reservationId,
        scenario: "error",
        attemptToken: "attempt-error-0003",
      },
      { now: new Date(BASE_NOW.getTime() + 40_000) },
    );
    expect(providerError).toMatchObject({
      paymentStatus: "exception",
      reservationStatus: "pending_payment",
    });
    expect(providerError.failureReason).toMatch(/provider error/i);

    await expect(
      processGuestDemoPayment({
        reservationId: hold.reservationId,
        scenario: "refund",
        attemptToken: "attempt-invalid-0004",
      }),
    ).rejects.toBeInstanceOf(BookingValidationError);
    await expect(
      processGuestDemoPayment({
        reservationId: hold.reservationId,
        scenario: "succeed",
        attemptToken: "bad",
      }),
    ).rejects.toBeInstanceOf(BookingValidationError);

    const failedView = await loadGuestBookingView(hold.reference, {
      now: new Date(BASE_NOW.getTime() + 45_000),
    });
    expect(failedView?.status).toBe("pending_payment");
    expect(failedView?.latestPayment).toMatchObject({
      status: "exception",
      failureReason: providerError.failureReason,
    });

    const confirmedAt = new Date(BASE_NOW.getTime() + 60_000);
    const succeeded = await processGuestDemoPayment(
      {
        reservationId: hold.reservationId,
        scenario: "succeed",
        attemptToken: "attempt-ok-0005",
      },
      { now: confirmedAt },
    );
    expect(succeeded).toMatchObject({
      paymentStatus: "succeeded",
      reservationStatus: "confirmed",
      failureReason: null,
    });

    const confirmedView = await loadGuestBookingView(hold.reference, {
      now: new Date(BASE_NOW.getTime() + 61_000),
    });
    expect(confirmedView?.status).toBe("confirmed");
    expect(confirmedView?.confirmedAt?.getTime()).toBe(confirmedAt.getTime());
    expect(confirmedView?.latestPayment?.status).toBe("succeeded");
    expect(
      await db
        .select()
        .from(roomOccupancy)
        .where(eq(roomOccupancy.reservationId, hold.reservationId)),
    ).toHaveLength(3);

    // A further success after confirmation is recorded as an exception and
    // never re-confirms or changes the original confirmation time.
    const afterConfirmed = await processGuestDemoPayment(
      {
        reservationId: hold.reservationId,
        scenario: "succeed",
        attemptToken: "attempt-late-0006",
      },
      { now: new Date(BASE_NOW.getTime() + 70_000) },
    );
    expect(afterConfirmed).toMatchObject({
      paymentStatus: "exception",
      reservationStatus: "confirmed",
    });
    expect(afterConfirmed.failureReason).toMatch(/no longer awaiting payment/i);

    const finalView = await loadGuestBookingView(hold.reference, {
      now: new Date(BASE_NOW.getTime() + 71_000),
    });
    expect(finalView?.confirmedAt?.getTime()).toBe(confirmedAt.getTime());
    expect(finalView?.latestPayment?.status).toBe("exception");
    const [reservation] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.id, hold.reservationId));
    expect(reservation.status).toBe("confirmed");
    expect(reservation.confirmedAt?.getTime()).toBe(confirmedAt.getTime());
    expect(
      await db
        .select()
        .from(reservationNights)
        .where(eq(reservationNights.reservationId, hold.reservationId)),
    ).toHaveLength(3);
  });

  it("records a late successful payment after expiry as an exception and never confirms", async () => {
    const fixture = await useFixture({ maxGuests: 1, baseRates: { 1: 100_000 } });
    const hold = await createGuestHold(fixture);
    const lateAt = new Date(BASE_NOW.getTime() + HOLD_MS + 1_000);

    const outcome = await processGuestDemoPayment(
      {
        reservationId: hold.reservationId,
        scenario: "succeed",
        attemptToken: "attempt-expired-01",
      },
      { now: lateAt },
    );

    expect(outcome).toMatchObject({
      paymentStatus: "exception",
      reservationStatus: "expired",
    });
    expect(outcome.failureReason).toMatch(/hold expired/i);

    const view = await loadGuestBookingView(hold.reference, {
      now: new Date(lateAt.getTime() + 1_000),
    });
    expect(view?.status).toBe("expired");
    expect(view?.confirmedAt).toBeNull();
    expect(view?.latestPayment?.status).toBe("exception");
    expect(
      await db
        .select()
        .from(roomOccupancy)
        .where(eq(roomOccupancy.reservationId, hold.reservationId)),
    ).toHaveLength(0);

    const [reservation] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.id, hold.reservationId));
    expect(reservation.status).toBe("expired");
    expect(reservation.confirmedAt).toBeNull();
  });

  it("records a guest cancellation request without changing the reservation, occupancy or payment", async () => {
    const fixture = await useFixture({ maxGuests: 1, baseRates: { 1: 100_000 } });
    const hold = await createGuestHold(fixture);
    const confirmed = await processGuestDemoPayment(
      {
        reservationId: hold.reservationId,
        scenario: "succeed",
        attemptToken: "attempt-cancel-0001",
      },
      { now: new Date(BASE_NOW.getTime() + 60_000) },
    );
    expect(confirmed.reservationStatus).toBe("confirmed");

    const submittedAt = new Date(BASE_NOW.getTime() + 2 * 60_000);
    const request = await submitGuestCancellationRequest(
      { reservationId: hold.reservationId, guestReason: "  Travel plans changed  " },
      { now: submittedAt },
    );
    expect(request.status).toBe("submitted");

    const view = await loadGuestBookingView(hold.reference, {
      now: new Date(BASE_NOW.getTime() + 3 * 60_000),
    });
    expect(view?.status).toBe("confirmed");
    expect(view?.cancelledAt).toBeNull();
    expect(view?.hasSubmittedCancellation).toBe(true);
    expect(view?.latestCancellation).toMatchObject({
      status: "submitted",
      guestReason: "Travel plans changed",
      reviewedAt: null,
      staffReason: null,
      refundDecision: null,
      refundAmountMinor: null,
      refundStatus: null,
    });
    expect(view?.latestCancellation?.createdAt.getTime()).toBe(submittedAt.getTime());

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

    const paymentRows = await db
      .select()
      .from(payments)
      .where(eq(payments.reservationId, hold.reservationId));
    expect(paymentRows).toHaveLength(1);
    expect(paymentRows[0]).toMatchObject({
      id: confirmed.paymentId,
      status: "succeeded",
    });

    await expect(
      submitGuestCancellationRequest(
        { reservationId: hold.reservationId, guestReason: "Again" },
        { now: new Date(BASE_NOW.getTime() + 4 * 60_000) },
      ),
    ).rejects.toBeInstanceOf(CancellationRequestDuplicateError);
  });

  it("rejects unknown room slugs when creating a guest hold", async () => {
    await expect(
      createGuestBookingHold(
        {
          roomSlug: `missing-${randomUUID()}`,
          checkInDate: FUTURE_STAY.checkInDate,
          checkOutDate: FUTURE_STAY.checkOutDate,
          guestCount: 1,
          ...uniqueGuest(),
        },
        { now: BASE_NOW },
      ),
    ).rejects.toBeInstanceOf(RoomTypeNotFoundError);
  });
});
