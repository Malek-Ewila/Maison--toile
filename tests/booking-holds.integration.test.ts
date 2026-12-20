import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "@/db";
import {
  auditLogs,
  payments,
  reservationNights,
  reservations,
  roomOccupancy,
} from "@/db/schema";
import { searchAvailability } from "@/modules/booking/availability";
import { RoomUnavailableError } from "@/modules/booking/errors";
import {
  createBookingHold,
  releaseExpiredHolds,
} from "@/modules/booking/holds";
import { isValidReservationReference } from "@/modules/booking/reference";
import { createDemoPaymentProvider } from "@/modules/payments/demo-provider";
import { processDepositPayment } from "@/modules/payments/deposit";
import type { PaymentProvider } from "@/modules/payments/provider";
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

async function createDefaultHold(fixture: BookingTestFixture, now = BASE_NOW) {
  return createBookingHold(
    {
      roomTypeId: fixture.roomTypeId,
      checkInDate: FUTURE_STAY.checkInDate,
      checkOutDate: FUTURE_STAY.checkOutDate,
      guestCount: 1,
      ...uniqueGuest(),
    },
    { now },
  );
}

describe("booking holds and exact expiry", () => {
  it("creates a pending hold with immutable pricing, nights, occupancy and audit rows", async () => {
    const fixture = await useFixture({
      baseRates: { 1: 100_000, 2: 150_000 },
      offers: [
        {
          name: "Ten Percent Three Nights",
          discountPercent: "10.00",
          minNights: 3,
          validFrom: "2099-05-01",
          validTo: "2099-05-31",
        },
      ],
    });
    const guest = uniqueGuest({ specialRequests: "  High floor please  " });

    const hold = await createBookingHold(
      {
        roomTypeId: fixture.roomTypeId,
        checkInDate: FUTURE_STAY.checkInDate,
        checkOutDate: FUTURE_STAY.checkOutDate,
        guestCount: 2,
        ...guest,
      },
      { now: BASE_NOW },
    );

    expect(isValidReservationReference(hold.reference)).toBe(true);
    expect(hold.status).toBe("pending_payment");
    expect(hold.holdExpiresAt.getTime()).toBe(BASE_NOW.getTime() + HOLD_MS);
    expect(hold.createdAt.getTime()).toBe(BASE_NOW.getTime());
    expect(hold.quote.subtotalMinor).toBe(450_000);
    expect(hold.quote.discountMinor).toBe(45_000);
    expect(hold.quote.totalMinor).toBe(405_000);
    expect(hold.depositDueMinor).toBe(101_250);

    const [reservation] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.id, hold.reservationId));
    expect(reservation).toMatchObject({
      reference: hold.reference,
      roomId: hold.roomId,
      roomTypeId: fixture.roomTypeId,
      guestName: guest.guestName,
      guestEmail: guest.guestEmail.toLowerCase(),
      guestPhone: guest.guestPhone,
      guestCount: 2,
      checkInDate: FUTURE_STAY.checkInDate,
      checkOutDate: FUTURE_STAY.checkOutDate,
      status: "pending_payment",
      source: "online",
      currency: "EGP",
      subtotalMinor: 450_000,
      discountMinor: 45_000,
      feesMinor: 0,
      totalMinor: 405_000,
      depositRatePercent: "25.00",
      depositDueMinor: 101_250,
      offerId: fixture.offers[0].id,
      offerName: "Ten Percent Three Nights",
      specialRequests: "High floor please",
      confirmedAt: null,
    });
    expect(reservation.holdExpiresAt?.getTime()).toBe(hold.holdExpiresAt.getTime());
    expect(reservation.cancellationPolicyText).toMatch(/Submitting a cancellation request/);

    const nights = await db
      .select()
      .from(reservationNights)
      .where(eq(reservationNights.reservationId, hold.reservationId));
    expect(nights).toHaveLength(3);
    expect(nights.map((night) => night.stayDate).sort()).toEqual([
      "2099-05-10",
      "2099-05-11",
      "2099-05-12",
    ]);
    for (const night of nights) {
      expect(night.guestCount).toBe(2);
      expect(night.baseRateMinor).toBe(150_000);
      expect(night.discountMinor).toBe(15_000);
      expect(night.netRateMinor).toBe(135_000);
      expect(night.offerId).toBe(fixture.offers[0].id);
      expect(night.offerName).toBe("Ten Percent Three Nights");
    }

    const occupancy = await db
      .select()
      .from(roomOccupancy)
      .where(eq(roomOccupancy.reservationId, hold.reservationId));
    expect(occupancy).toHaveLength(3);
    expect(occupancy.every((row) => row.roomId === hold.roomId)).toBe(true);
    expect(occupancy.map((row) => row.stayDate).sort()).toEqual([
      "2099-05-10",
      "2099-05-11",
      "2099-05-12",
    ]);

    const audits = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.reservationId, hold.reservationId));
    const createdAudit = audits.find((row) => row.action === "reservation.hold_created");
    expect(createdAudit?.actorType).toBe("guest");
    expect(createdAudit?.entityType).toBe("reservation");
  });

  it("expires at exactly 15 minutes, releases occupancy and is idempotent", async () => {
    const fixture = await useFixture({
      maxGuests: 1,
      baseRates: { 1: 100_000 },
    });
    const hold = await createDefaultHold(fixture);
    expect(hold.holdExpiresAt.getTime() - hold.createdAt.getTime()).toBe(15 * 60_000);

    const justBefore = await releaseExpiredHolds({
      now: new Date(hold.holdExpiresAt.getTime() - 1000),
    });
    expect(justBefore.releasedReservationIds).not.toContain(hold.reservationId);

    const [stillPending] = await db
      .select({ status: reservations.status })
      .from(reservations)
      .where(eq(reservations.id, hold.reservationId));
    expect(stillPending.status).toBe("pending_payment");
    expect(
      await db
        .select()
        .from(roomOccupancy)
        .where(eq(roomOccupancy.reservationId, hold.reservationId)),
    ).toHaveLength(3);

    const atExpiry = await releaseExpiredHolds({ now: hold.holdExpiresAt });
    expect(atExpiry.releasedReservationIds).toContain(hold.reservationId);

    const [expired] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.id, hold.reservationId));
    expect(expired.status).toBe("expired");
    expect(expired.confirmedAt).toBeNull();
    expect(
      await db
        .select()
        .from(roomOccupancy)
        .where(eq(roomOccupancy.reservationId, hold.reservationId)),
    ).toHaveLength(0);

    const audits = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.reservationId, hold.reservationId));
    const expiryAudit = audits.find((row) => row.action === "reservation.expired");
    expect(expiryAudit?.actorType).toBe("system");

    const repeat = await releaseExpiredHolds({ now: hold.holdExpiresAt });
    expect(repeat.releasedReservationIds).not.toContain(hold.reservationId);

    const availability = await searchAvailability(
      {
        checkInDate: FUTURE_STAY.checkInDate,
        checkOutDate: FUTURE_STAY.checkOutDate,
        guestCount: 1,
      },
      { now: hold.holdExpiresAt },
    );
    const type = availability.roomTypes.find(
      (candidate) => candidate.roomType.id === fixture.roomTypeId,
    );
    expect(type?.availableRoomCount).toBe(1);

    const rebooked = await createBookingHold(
      {
        roomTypeId: fixture.roomTypeId,
        checkInDate: FUTURE_STAY.checkInDate,
        checkOutDate: FUTURE_STAY.checkOutDate,
        guestCount: 1,
        ...uniqueGuest(),
      },
      { now: hold.holdExpiresAt },
    );
    expect(rebooked.reservationId).not.toBe(hold.reservationId);
    expect(rebooked.reference).not.toBe(hold.reference);
  });

  it("prevents double booking under concurrent holds on the same room-nights", async () => {
    const fixture = await useFixture({
      maxGuests: 1,
      baseRates: { 1: 100_000 },
    });

    const attempts = Array.from({ length: 5 }, () =>
      createBookingHold(
        {
          roomTypeId: fixture.roomTypeId,
          checkInDate: FUTURE_STAY.checkInDate,
          checkOutDate: FUTURE_STAY.checkOutDate,
          guestCount: 1,
          ...uniqueGuest(),
        },
        { now: BASE_NOW },
      ),
    );
    const settled = await Promise.allSettled(attempts);

    const fulfilled = settled.filter((result) => result.status === "fulfilled");
    const rejected = settled.filter((result) => result.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(4);
    for (const result of rejected) {
      expect(result.status === "rejected" && result.reason).toBeInstanceOf(RoomUnavailableError);
    }

    const rows = await db
      .select()
      .from(reservations)
      .where(eq(reservations.roomTypeId, fixture.roomTypeId));
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("pending_payment");

    const occupancy = await db
      .select()
      .from(roomOccupancy)
      .where(eq(roomOccupancy.roomId, fixture.roomIds[0]));
    expect(occupancy).toHaveLength(3);
    expect(new Set(occupancy.map((row) => row.reservationId)).size).toBe(1);
    expect(occupancy[0].reservationId).toBe(rows[0].id);
  });
});

describe("deposit payment and automatic confirmation", () => {
  it("confirms after a successful demo deposit and is idempotent on replay", async () => {
    const fixture = await useFixture({
      maxGuests: 1,
      baseRates: { 1: 100_000 },
    });
    const hold = await createDefaultHold(fixture);
    const paidAt = new Date(BASE_NOW.getTime() + 2 * 60_000);

    const outcome = await processDepositPayment(
      { reservationId: hold.reservationId, idempotencyKey: "payment-success-1" },
      { now: paidAt, provider: createDemoPaymentProvider("succeed") },
    );

    expect(outcome.paymentStatus).toBe("succeeded");
    expect(outcome.reservationStatus).toBe("confirmed");
    expect(outcome.providerRef).toBe(`demo_${outcome.paymentId}`);
    expect(outcome.failureReason).toBeNull();

    const [reservation] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.id, hold.reservationId));
    expect(reservation.status).toBe("confirmed");
    expect(reservation.confirmedAt?.getTime()).toBe(paidAt.getTime());
    expect(reservation.holdExpiresAt?.getTime()).toBe(hold.holdExpiresAt.getTime());

    const paymentRows = await db
      .select()
      .from(payments)
      .where(eq(payments.reservationId, hold.reservationId));
    expect(paymentRows).toHaveLength(1);
    expect(paymentRows[0]).toMatchObject({
      id: outcome.paymentId,
      provider: "demo",
      status: "succeeded",
      amountMinor: hold.depositDueMinor,
      currency: "EGP",
      idempotencyKey: "payment-success-1",
      providerRef: outcome.providerRef,
      failureReason: null,
    });
    expect(paymentRows[0].processedAt?.getTime()).toBe(paidAt.getTime());
    expect(
      await db
        .select()
        .from(roomOccupancy)
        .where(eq(roomOccupancy.reservationId, hold.reservationId)),
    ).toHaveLength(3);

    const audits = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.reservationId, hold.reservationId));
    expect(audits.some((row) => row.action === "payment.succeeded" && row.actorType === "guest")).toBe(true);
    expect(
      audits.some((row) => row.action === "reservation.confirmed" && row.actorType === "system"),
    ).toBe(true);

    const throwingProvider: PaymentProvider = {
      id: "should-not-be-called",
      async charge() {
        throw new Error("Replay must not charge again");
      },
    };
    const replay = await processDepositPayment(
      { reservationId: hold.reservationId, idempotencyKey: "payment-success-1" },
      { now: new Date(paidAt.getTime() + 60_000), provider: throwingProvider },
    );
    expect(replay).toEqual(outcome);
    expect(
      await db
        .select()
        .from(payments)
        .where(eq(payments.reservationId, hold.reservationId)),
    ).toHaveLength(1);

    // A confirmed reservation is never expired by the hold sweeper.
    const sweep = await releaseExpiredHolds({
      now: new Date(hold.holdExpiresAt.getTime() + 60_000),
    });
    expect(sweep.releasedReservationIds).not.toContain(hold.reservationId);
    const [afterSweep] = await db
      .select({ status: reservations.status })
      .from(reservations)
      .where(eq(reservations.id, hold.reservationId));
    expect(afterSweep.status).toBe("confirmed");
    expect(
      await db
        .select()
        .from(roomOccupancy)
        .where(eq(roomOccupancy.reservationId, hold.reservationId)),
    ).toHaveLength(3);
  });

  it("does not extend the hold after a failed payment and confirms on a retry inside the hold", async () => {
    const fixture = await useFixture({
      maxGuests: 1,
      baseRates: { 1: 100_000 },
    });
    const hold = await createDefaultHold(fixture);
    const originalExpiry = hold.holdExpiresAt.getTime();

    const failedAt = new Date(BASE_NOW.getTime() + 5 * 60_000);
    const failed = await processDepositPayment(
      { reservationId: hold.reservationId, idempotencyKey: "retry-failed" },
      { now: failedAt, provider: createDemoPaymentProvider("fail") },
    );
    expect(failed.paymentStatus).toBe("failed");
    expect(failed.reservationStatus).toBe("pending_payment");
    expect(failed.failureReason).toMatch(/declined/);

    const [afterFailure] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.id, hold.reservationId));
    expect(afterFailure.status).toBe("pending_payment");
    expect(afterFailure.holdExpiresAt?.getTime()).toBe(originalExpiry);
    expect(
      await db
        .select()
        .from(roomOccupancy)
        .where(eq(roomOccupancy.reservationId, hold.reservationId)),
    ).toHaveLength(3);
    const [failedPayment] = await db
      .select()
      .from(payments)
      .where(eq(payments.id, failed.paymentId));
    expect(failedPayment.status).toBe("failed");
    expect(failedPayment.processedAt?.getTime()).toBe(failedAt.getTime());

    // Refreshing availability at +10 minutes does not move the hold.
    const availability = await searchAvailability(
      {
        checkInDate: FUTURE_STAY.checkInDate,
        checkOutDate: FUTURE_STAY.checkOutDate,
        guestCount: 1,
      },
      { now: new Date(BASE_NOW.getTime() + 10 * 60_000) },
    );
    const type = availability.roomTypes.find(
      (candidate) => candidate.roomType.id === fixture.roomTypeId,
    );
    expect(type?.availableRoomCount).toBe(0);

    const retryAt = new Date(BASE_NOW.getTime() + 10 * 60_000);
    const retry = await processDepositPayment(
      { reservationId: hold.reservationId, idempotencyKey: "retry-success" },
      { now: retryAt, provider: createDemoPaymentProvider("succeed") },
    );
    expect(retry.paymentStatus).toBe("succeeded");
    expect(retry.reservationStatus).toBe("confirmed");

    const [confirmed] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.id, hold.reservationId));
    expect(confirmed.status).toBe("confirmed");
    expect(confirmed.confirmedAt?.getTime()).toBe(retryAt.getTime());
    expect(confirmed.holdExpiresAt?.getTime()).toBe(originalExpiry);

    const paymentsForReservation = await db
      .select()
      .from(payments)
      .where(eq(payments.reservationId, hold.reservationId));
    expect(paymentsForReservation.map((row) => row.status).sort()).toEqual([
      "failed",
      "succeeded",
    ]);
  });

  it("records a late-payment exception and never confirms after expiry", async () => {
    const fixture = await useFixture({
      maxGuests: 1,
      baseRates: { 1: 100_000 },
    });
    const hold = await createDefaultHold(fixture);

    // Exactly at hold expiry the hold is already expired.
    const outcome = await processDepositPayment(
      { reservationId: hold.reservationId, idempotencyKey: "late-payment-1" },
      { now: hold.holdExpiresAt, provider: createDemoPaymentProvider("succeed") },
    );
    expect(outcome.paymentStatus).toBe("exception");
    expect(outcome.reservationStatus).toBe("expired");
    expect(outcome.failureReason).toMatch(/hold expired/i);
    expect(outcome.providerRef).toBe(`demo_${outcome.paymentId}`);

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

    const [payment] = await db.select().from(payments).where(eq(payments.id, outcome.paymentId));
    expect(payment.status).toBe("exception");
    expect(payment.providerRef).toBe(outcome.providerRef);
    expect(payment.processedAt?.getTime()).toBe(hold.holdExpiresAt.getTime());
    expect(payment.failureReason).toMatch(/hold expired/i);

    const audits = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.reservationId, hold.reservationId));
    expect(audits.some((row) => row.action === "payment.exception")).toBe(true);
    expect(audits.some((row) => row.action === "reservation.expired")).toBe(true);
    expect(audits.some((row) => row.action === "reservation.confirmed")).toBe(false);
  });

  it("handles an expiry-versus-payment race without confirming a released hold", async () => {
    const fixture = await useFixture({
      maxGuests: 1,
      baseRates: { 1: 100_000 },
    });
    const hold = await createDefaultHold(fixture);
    const settleAt = new Date(hold.holdExpiresAt.getTime() + 1000);

    let signalStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      signalStarted = resolve;
    });
    let releaseProvider!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseProvider = resolve;
    });

    const provider: PaymentProvider = {
      id: "demo-race",
      async charge(request) {
        signalStarted();
        await gate;
        return { status: "succeeded", providerRef: `race_${request.paymentId}` };
      },
    };

    const paymentPromise = processDepositPayment(
      { reservationId: hold.reservationId, idempotencyKey: "race-payment-1" },
      { now: settleAt, provider },
    );
    await started;

    // While the provider is "in flight", the hold expires and releases room-nights.
    const expired = await releaseExpiredHolds({ now: settleAt });
    expect(expired.releasedReservationIds).toContain(hold.reservationId);
    releaseProvider();

    const outcome = await paymentPromise;
    expect(outcome.paymentStatus).toBe("exception");
    expect(outcome.reservationStatus).toBe("expired");
    expect(outcome.failureReason).toMatch(/no longer awaiting payment|hold expired/i);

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

  it("never confirms if room-night ownership was lost before settlement", async () => {
    const fixture = await useFixture({
      maxGuests: 1,
      baseRates: { 1: 100_000 },
    });
    const hold = await createDefaultHold(fixture);

    await db.delete(roomOccupancy).where(eq(roomOccupancy.reservationId, hold.reservationId));

    const outcome = await processDepositPayment(
      { reservationId: hold.reservationId, idempotencyKey: "ownership-lost-1" },
      {
        now: new Date(BASE_NOW.getTime() + 2 * 60_000),
        provider: createDemoPaymentProvider("succeed"),
      },
    );
    expect(outcome.paymentStatus).toBe("exception");
    expect(outcome.reservationStatus).toBe("pending_payment");
    expect(outcome.failureReason).toMatch(/ownership had been lost/i);

    const [reservation] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.id, hold.reservationId));
    expect(reservation.status).toBe("pending_payment");
    expect(reservation.confirmedAt).toBeNull();
  });

  it("keeps reservation pending for pending or errored provider outcomes", async () => {
    const fixture = await useFixture({
      maxGuests: 1,
      baseRates: { 1: 100_000 },
    });
    const hold = await createDefaultHold(fixture);

    const pending = await processDepositPayment(
      { reservationId: hold.reservationId, idempotencyKey: "pending-1" },
      {
        now: new Date(BASE_NOW.getTime() + 60_000),
        provider: createDemoPaymentProvider("pending"),
      },
    );
    expect(pending.paymentStatus).toBe("pending");
    expect(pending.reservationStatus).toBe("pending_payment");
    expect(pending.providerRef).toMatch(/^demo_pending_/);
    expect(
      await db
        .select()
        .from(roomOccupancy)
        .where(eq(roomOccupancy.reservationId, hold.reservationId)),
    ).toHaveLength(3);

    const errored = await processDepositPayment(
      { reservationId: hold.reservationId, idempotencyKey: "error-1" },
      {
        now: new Date(BASE_NOW.getTime() + 2 * 60_000),
        provider: createDemoPaymentProvider("error"),
      },
    );
    expect(errored.paymentStatus).toBe("exception");
    expect(errored.reservationStatus).toBe("pending_payment");
    expect(errored.failureReason).toMatch(/Payment provider error/);

    const [reservation] = await db
      .select({ status: reservations.status })
      .from(reservations)
      .where(eq(reservations.id, hold.reservationId));
    expect(reservation.status).toBe("pending_payment");
  });
});
