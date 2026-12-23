import { and, eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "@/db";
import {
  auditLogs,
  cancellationRequests,
  payments,
  reservationNights,
  reservations,
  roomOccupancy,
} from "@/db/schema";
import {
  cancelReservationByStaff,
  submitGuestCancellationRequest,
} from "@/modules/booking/cancellations";
import {
  BookingValidationError,
  CancellationRequestDuplicateError,
  GuestCapacityError,
  InvalidReservationTransitionError,
  ReservationNotCancellableError,
  ReservationNotModifiableError,
  RoomUnavailableError,
  StaffAuthorizationError,
} from "@/modules/booking/errors";
import { createBookingHold } from "@/modules/booking/holds";
import {
  checkInReservation,
  checkOutReservation,
  createPhoneBooking,
  modifyReservation,
} from "@/modules/booking/staff-bookings";
import { createDemoPaymentProvider } from "@/modules/payments/demo-provider";
import { processDepositPayment } from "@/modules/payments/deposit";
import {
  listCancellationQueue,
  listPendingCancellations,
  loadReceptionToday,
  loadReservationDetail,
  loadRoomCalendar,
  searchReceptionReservations,
} from "@/modules/reception/queries";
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

function phoneInput(
  fixture: BookingTestFixture,
  overrides: Partial<Parameters<typeof createPhoneBooking>[0]> = {},
): Parameters<typeof createPhoneBooking>[0] {
  return {
    actorUserId: "placeholder",
    roomTypeId: fixture.roomTypeId,
    checkInDate: FUTURE_STAY.checkInDate,
    checkOutDate: FUTURE_STAY.checkOutDate,
    guestCount: 1,
    ...uniqueGuest(),
    ...overrides,
  };
}

async function createConfirmedOnlineReservation(
  fixture: BookingTestFixture,
  dates: { checkInDate: string; checkOutDate: string } = FUTURE_STAY,
) {
  const hold = await createBookingHold(
    {
      roomTypeId: fixture.roomTypeId,
      checkInDate: dates.checkInDate,
      checkOutDate: dates.checkOutDate,
      guestCount: 1,
      ...uniqueGuest(),
    },
    { now: BASE_NOW },
  );
  const paidAt = new Date(BASE_NOW.getTime() + 60_000);
  const outcome = await processDepositPayment(
    { reservationId: hold.reservationId, idempotencyKey: `staff-test-${hold.reservationId}` },
    { now: paidAt, provider: createDemoPaymentProvider("succeed") },
  );
  expect(outcome.reservationStatus).toBe("confirmed");
  return { hold, outcome, paidAt };
}

describe("phone bookings", () => {
  it("creates a confirmed phone booking with kernel snapshots, occupancy, audit attribution and no payment", async () => {
    const fixture = await useFixture({
      maxGuests: 2,
      baseRates: { 1: 100_000, 2: 160_000 },
      offers: [
        {
          name: "Spring 10",
          discountPercent: "10",
          minNights: 2,
          validFrom: "2099-01-01",
          validTo: "2099-12-31",
        },
      ],
    });
    const { receptionist } = await getSeedStaff();
    const guest = uniqueGuest();

    const result = await createPhoneBooking(
      {
        actorUserId: receptionist.id,
        roomTypeId: fixture.roomTypeId,
        checkInDate: FUTURE_STAY.checkInDate,
        checkOutDate: FUTURE_STAY.checkOutDate,
        guestCount: 2,
        guestName: guest.guestName,
        guestPhone: guest.guestPhone,
        specialRequests: "High floor please",
      },
      { now: BASE_NOW },
    );

    expect(result.status).toBe("confirmed");
    expect(result.totalMinor).toBe(3 * 160_000 - 3 * 16_000);
    expect(result.discountMinor).toBe(3 * 16_000);

    const [reservation] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.id, result.reservationId));
    expect(reservation).toMatchObject({
      source: "phone",
      status: "confirmed",
      guestEmail: "",
      guestName: guest.guestName,
      guestPhone: guest.guestPhone,
      createdByUserId: receptionist.id,
      updatedByUserId: receptionist.id,
      offerName: "Spring 10",
      holdExpiresAt: null,
      confirmedAt: BASE_NOW,
      specialRequests: "High floor please",
    });

    const nights = await db
      .select()
      .from(reservationNights)
      .where(eq(reservationNights.reservationId, result.reservationId));
    expect(nights).toHaveLength(3);
    for (const night of nights) {
      expect(night).toMatchObject({
        guestCount: 2,
        baseRateMinor: 160_000,
        discountMinor: 16_000,
        netRateMinor: 144_000,
        offerName: "Spring 10",
      });
    }

    const occupancy = await db
      .select()
      .from(roomOccupancy)
      .where(eq(roomOccupancy.reservationId, result.reservationId));
    expect(occupancy).toHaveLength(3);
    expect(occupancy.every((row) => row.roomId === result.roomId && row.roomBlockId === null)).toBe(true);

    expect(
      await db.select().from(payments).where(eq(payments.reservationId, result.reservationId)),
    ).toHaveLength(0);

    const audit = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.reservationId, result.reservationId));
    expect(audit.some((row) => row.action === "reservation.phone_created")).toBe(true);
    expect(audit.find((row) => row.action === "reservation.phone_created")).toMatchObject({
      actorType: "staff",
      actorUserId: receptionist.id,
    });
  });

  it("enforces capacity, date order and staff authorization", async () => {
    const fixture = await useFixture({ maxGuests: 2, baseRates: { 1: 100_000, 2: 160_000 } });
    const { receptionist } = await getSeedStaff();

    await expect(
      createPhoneBooking(
        phoneInput(fixture, { actorUserId: receptionist.id, guestCount: 3 }),
        { now: BASE_NOW },
      ),
    ).rejects.toBeInstanceOf(GuestCapacityError);

    await expect(
      createPhoneBooking(
        phoneInput(fixture, {
          actorUserId: receptionist.id,
          checkInDate: "2099-05-13",
          checkOutDate: "2099-05-10",
        }),
        { now: BASE_NOW },
      ),
    ).rejects.toBeInstanceOf(BookingValidationError);

    await expect(
      createPhoneBooking(
        phoneInput(fixture, { actorUserId: "missing-staff-id" }),
        { now: BASE_NOW },
      ),
    ).rejects.toBeInstanceOf(StaffAuthorizationError);
  });

  it("rejects overlapping bookings against a single room, including concurrent attempts", async () => {
    const fixture = await useFixture({ maxGuests: 1, baseRates: { 1: 100_000 } });
    const { receptionist } = await getSeedStaff();

    const first = await createPhoneBooking(
      phoneInput(fixture, { actorUserId: receptionist.id }),
      { now: BASE_NOW },
    );

    await expect(
      createPhoneBooking(
        phoneInput(fixture, { actorUserId: receptionist.id }),
        { now: new Date(BASE_NOW.getTime() + 60_000) },
      ),
    ).rejects.toBeInstanceOf(RoomUnavailableError);

    // A non-overlapping second stay on the same room is allowed.
    const second = await createPhoneBooking(
      phoneInput(fixture, {
        actorUserId: receptionist.id,
        checkInDate: "2099-05-13",
        checkOutDate: "2099-05-15",
      }),
      { now: new Date(BASE_NOW.getTime() + 120_000) },
    );
    expect(second.reservationId).not.toBe(first.reservationId);

    // A separate fixture forces true concurrent overlap on one room.
    const raceFixture = await useFixture({ maxGuests: 1, baseRates: { 1: 100_000 } });
    const results = await Promise.allSettled([
      createPhoneBooking(phoneInput(raceFixture, { actorUserId: receptionist.id }), {
        now: BASE_NOW,
      }),
      createPhoneBooking(phoneInput(raceFixture, { actorUserId: receptionist.id }), {
        now: BASE_NOW,
      }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejection = results.find((result) => result.status === "rejected");
    expect(rejection && rejection.status === "rejected" ? rejection.reason : null).toBeInstanceOf(
      RoomUnavailableError,
    );
  });
});

describe("reservation modification", () => {
  it("replaces nights and occupancy, reprices, preserves payments and keeps the old room free", async () => {
    const fixture = await useFixture({
      maxGuests: 2,
      baseRates: { 1: 100_000, 2: 170_000 },
      roomLabels: ["T1", "T2"],
    });
    const { receptionist } = await getSeedStaff();
    const { hold, outcome } = await createConfirmedOnlineReservation(fixture);
    const paymentBefore = await db
      .select()
      .from(payments)
      .where(eq(payments.id, outcome.paymentId));

    const modifiedAt = new Date(BASE_NOW.getTime() + 10 * 60_000);
    const modified = await modifyReservation(
      {
        actorUserId: receptionist.id,
        reservationId: hold.reservationId,
        roomTypeId: fixture.roomTypeId,
        roomId: fixture.rooms[1].id,
        checkInDate: "2099-05-20",
        checkOutDate: "2099-05-23",
        guestCount: 2,
        ...uniqueGuest({ guestName: "Updated Guest" }),
      },
      { now: modifiedAt },
    );

    expect(modified.roomId).toBe(fixture.rooms[1].id);
    expect(modified.totalMinor).toBe(3 * 170_000);
    expect(modified.status).toBe("confirmed");

    const [reservation] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.id, hold.reservationId));
    expect(reservation).toMatchObject({
      roomId: fixture.rooms[1].id,
      checkInDate: "2099-05-20",
      checkOutDate: "2099-05-23",
      guestName: "Updated Guest",
      guestCount: 2,
      totalMinor: 510_000,
      status: "confirmed",
      updatedByUserId: receptionist.id,
    });

    const nights = await db
      .select()
      .from(reservationNights)
      .where(eq(reservationNights.reservationId, hold.reservationId));
    expect(nights.map((night) => night.stayDate).sort()).toEqual([
      "2099-05-20",
      "2099-05-21",
      "2099-05-22",
    ]);

    const occupancy = await db
      .select()
      .from(roomOccupancy)
      .where(eq(roomOccupancy.reservationId, hold.reservationId));
    expect(occupancy).toHaveLength(3);
    expect(occupancy.every((row) => row.roomId === fixture.rooms[1].id)).toBe(true);

    // Old room-nights are free again; old snapshot was replaced.
    const oldRoomOccupancy = await db
      .select()
      .from(roomOccupancy)
      .where(
        and(
          eq(roomOccupancy.roomId, fixture.rooms[0].id),
          eq(roomOccupancy.reservationId, hold.reservationId),
        ),
      );
    expect(oldRoomOccupancy).toHaveLength(0);

    const paymentAfter = await db
      .select()
      .from(payments)
      .where(eq(payments.id, outcome.paymentId));
    expect(paymentAfter).toEqual(paymentBefore);
  });

  it("rolls back everything when the target room is occupied", async () => {
    const fixture = await useFixture({
      maxGuests: 1,
      baseRates: { 1: 100_000 },
      roomLabels: ["A", "B"],
    });
    const { receptionist } = await getSeedStaff();
    const bookingA = await createPhoneBooking(
      phoneInput(fixture, { actorUserId: receptionist.id, roomId: fixture.rooms[0].id }),
      { now: BASE_NOW },
    );
    const bookingB = await createPhoneBooking(
      phoneInput(fixture, { actorUserId: receptionist.id, roomId: fixture.rooms[1].id }),
      { now: BASE_NOW },
    );

    await expect(
      modifyReservation(
        {
          actorUserId: receptionist.id,
          reservationId: bookingA.reservationId,
          roomTypeId: fixture.roomTypeId,
          roomId: fixture.rooms[1].id,
          checkInDate: FUTURE_STAY.checkInDate,
          checkOutDate: FUTURE_STAY.checkOutDate,
          guestCount: 1,
          ...uniqueGuest({ guestName: "Should Not Persist" }),
        },
        { now: new Date(BASE_NOW.getTime() + 60_000) },
      ),
    ).rejects.toBeInstanceOf(RoomUnavailableError);

    const [unchanged] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.id, bookingA.reservationId));
    expect(unchanged).toMatchObject({
      roomId: fixture.rooms[0].id,
      guestName: bookingA.guestName,
      totalMinor: bookingA.totalMinor,
    });
    const nights = await db
      .select()
      .from(reservationNights)
      .where(eq(reservationNights.reservationId, bookingA.reservationId));
    expect(nights).toHaveLength(3);
    const occupancy = await db
      .select()
      .from(roomOccupancy)
      .where(eq(roomOccupancy.reservationId, bookingA.reservationId));
    expect(occupancy).toHaveLength(3);
    expect(occupancy.every((row) => row.roomId === fixture.rooms[0].id)).toBe(true);

    // Booking B is untouched.
    expect(
      await db
        .select()
        .from(roomOccupancy)
        .where(eq(roomOccupancy.reservationId, bookingB.reservationId)),
    ).toHaveLength(3);
  });

  it("rejects modification after check-in", async () => {
    const fixture = await useFixture({ maxGuests: 1, baseRates: { 1: 100_000 } });
    const { receptionist } = await getSeedStaff();
    const booking = await createPhoneBooking(
      phoneInput(fixture, { actorUserId: receptionist.id }),
      { now: BASE_NOW },
    );
    await checkInReservation(
      { reservationId: booking.reservationId, actorUserId: receptionist.id },
      { now: new Date(BASE_NOW.getTime() + 120_000) },
    );

    await expect(
      modifyReservation(
        {
          actorUserId: receptionist.id,
          reservationId: booking.reservationId,
          roomTypeId: fixture.roomTypeId,
          checkInDate: "2099-05-20",
          checkOutDate: "2099-05-22",
          guestCount: 1,
          ...uniqueGuest(),
        },
        { now: new Date(BASE_NOW.getTime() + 180_000) },
      ),
    ).rejects.toBeInstanceOf(ReservationNotModifiableError);
  });
});

describe("check-in, check-out and direct cancellation", () => {
  it("transitions confirmed → checked_in → checked_out while preserving occupancy and writes staff audit rows", async () => {
    const fixture = await useFixture({ maxGuests: 1, baseRates: { 1: 100_000 } });
    const { receptionist } = await getSeedStaff();
    const booking = await createPhoneBooking(
      phoneInput(fixture, { actorUserId: receptionist.id }),
      { now: BASE_NOW },
    );

    const checkInAt = new Date(BASE_NOW.getTime() + 120_000);
    const checkedIn = await checkInReservation(
      { reservationId: booking.reservationId, actorUserId: receptionist.id },
      { now: checkInAt },
    );
    expect(checkedIn.status).toBe("checked_in");

    let [row] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.id, booking.reservationId));
    expect(row.status).toBe("checked_in");
    expect(row.checkedInAt).toEqual(checkInAt);
    expect(
      await db
        .select()
        .from(roomOccupancy)
        .where(eq(roomOccupancy.reservationId, booking.reservationId)),
    ).toHaveLength(3);

    await expect(
      checkInReservation(
        { reservationId: booking.reservationId, actorUserId: receptionist.id },
        { now: checkInAt },
      ),
    ).rejects.toBeInstanceOf(InvalidReservationTransitionError);

    const checkOutAt = new Date(BASE_NOW.getTime() + 180_000);
    const checkedOut = await checkOutReservation(
      { reservationId: booking.reservationId, actorUserId: receptionist.id },
      { now: checkOutAt },
    );
    expect(checkedOut.status).toBe("checked_out");
    [row] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.id, booking.reservationId));
    expect(row.status).toBe("checked_out");
    expect(row.checkedOutAt).toEqual(checkOutAt);
    expect(
      await db
        .select()
        .from(roomOccupancy)
        .where(eq(roomOccupancy.reservationId, booking.reservationId)),
    ).toHaveLength(3);

    const audit = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.reservationId, booking.reservationId));
    expect(audit.map((entry) => entry.action)).toEqual(
      expect.arrayContaining([
        "reservation.phone_created",
        "reservation.checked_in",
        "reservation.checked_out",
      ]),
    );
    expect(audit.every((entry) => entry.actorUserId === receptionist.id)).toBe(true);
  });

  it("cancels directly with recorded refund only, releasing occupancy and blocking when a guest request is pending", async () => {
    const fixture = await useFixture({ maxGuests: 1, baseRates: { 1: 100_000 } });
    const { receptionist } = await getSeedStaff();
    const { hold, outcome } = await createConfirmedOnlineReservation(fixture);
    const paymentBefore = await db
      .select()
      .from(payments)
      .where(eq(payments.id, outcome.paymentId));

    const cancelAt = new Date(BASE_NOW.getTime() + 10 * 60_000);
    const cancelled = await cancelReservationByStaff(
      {
        reservationId: hold.reservationId,
        actorUserId: receptionist.id,
        staffReason: "Guest called the front desk",
        refundDecision: "full",
        refundAmountMinor: 25_000,
      },
      { now: cancelAt },
    );

    expect(cancelled).toMatchObject({
      status: "approved",
      reservationStatus: "cancelled",
      reviewedByUserId: receptionist.id,
      refundDecision: "full",
      refundAmountMinor: 25_000,
      refundStatus: "recorded_not_processed",
    });

    const [requestRow] = await db
      .select()
      .from(cancellationRequests)
      .where(eq(cancellationRequests.id, cancelled.requestId));
    expect(requestRow).toMatchObject({
      initiatedBy: "staff",
      status: "approved",
      refundDecision: "full",
      refundAmountMinor: 25_000,
      refundStatus: "recorded_not_processed",
    });

    const [reservation] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.id, hold.reservationId));
    expect(reservation.status).toBe("cancelled");
    expect(reservation.cancelledAt).toEqual(cancelAt);
    expect(
      await db
        .select()
        .from(roomOccupancy)
        .where(eq(roomOccupancy.reservationId, hold.reservationId)),
    ).toHaveLength(0);
    expect(
      await db.select().from(payments).where(eq(payments.id, outcome.paymentId)),
    ).toEqual(paymentBefore);

    const audit = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.reservationId, hold.reservationId));
    const cancelAudit = audit.find((entry) => entry.action === "cancellation.direct_cancellation");
    expect(cancelAudit?.actorUserId).toBe(receptionist.id);

    await expect(
      cancelReservationByStaff(
        {
          reservationId: hold.reservationId,
          actorUserId: receptionist.id,
          staffReason: "Again",
          refundDecision: "none",
          refundAmountMinor: 0,
        },
        { now: cancelAt },
      ),
    ).rejects.toBeInstanceOf(ReservationNotCancellableError);

    // A pending guest request blocks direct cancellation until reviewed.
    const secondFixture = await useFixture({ maxGuests: 1, baseRates: { 1: 100_000 } });
    const second = await createConfirmedOnlineReservation(secondFixture);
    const request = await submitGuestCancellationRequest(
      { reservationId: second.hold.reservationId, guestReason: "Need to cancel" },
      { now: cancelAt },
    );
    await expect(
      cancelReservationByStaff(
        {
          reservationId: second.hold.reservationId,
          actorUserId: receptionist.id,
          staffReason: "Direct cancel",
          refundDecision: "none",
          refundAmountMinor: 0,
        },
        { now: cancelAt },
      ),
    ).rejects.toBeInstanceOf(CancellationRequestDuplicateError);
    expect(
      await db
        .select()
        .from(roomOccupancy)
        .where(eq(roomOccupancy.reservationId, second.hold.reservationId)),
    ).toHaveLength(3);

    const queue = await listCancellationQueue({ now: cancelAt });
    expect(queue.submitted.some((item) => item.requestId === request.requestId)).toBe(true);
    const pending = await listPendingCancellations({ now: cancelAt });
    expect(pending.some((item) => item.requestId === request.requestId)).toBe(true);
  });
});

describe("reception read models", () => {
  it("builds today dashboard, search, detail, calendar and cancellation queue from live rows", async () => {
    const fixture = await useFixture({
      maxGuests: 1,
      baseRates: { 1: 100_000 },
      roomLabels: ["R1"],
    });
    const { receptionist } = await getSeedStaff();
    const arrivalDay = "2027-05-10";
    const now = new Date("2027-05-10T10:00:00.000Z");
    const guest = uniqueGuest({ guestName: "Calendar Guest" });
    const hold = await createBookingHold(
      {
        roomTypeId: fixture.roomTypeId,
        checkInDate: arrivalDay,
        checkOutDate: "2027-05-13",
        guestCount: 1,
        ...guest,
      },
      { now },
    );
    await processDepositPayment(
      { reservationId: hold.reservationId, idempotencyKey: `dashboard-${hold.reservationId}` },
      { now: new Date(now.getTime() + 60_000), provider: createDemoPaymentProvider("succeed") },
    );

    const today = await loadReceptionToday({ now: new Date(now.getTime() + 120_000) });
    expect(today.today).toBe(arrivalDay);
    expect(today.arrivals.some((item) => item.id === hold.reservationId)).toBe(true);
    expect(today.inHouse).toHaveLength(0);

    const search = await searchReceptionReservations(
      { q: hold.reference, status: "confirmed" },
      { now: new Date(now.getTime() + 120_000) },
    );
    expect(search.results.map((item) => item.id)).toContain(hold.reservationId);
    const byGuest = await searchReceptionReservations(
      { q: "Calendar Guest" },
      { now: new Date(now.getTime() + 120_000) },
    );
    expect(byGuest.results.map((item) => item.id)).toContain(hold.reservationId);

    const detail = await loadReservationDetail(hold.reservationId, {
      now: new Date(now.getTime() + 120_000),
    });
    expect(detail?.reservation.reference).toBe(hold.reference);
    expect(detail?.nights).toHaveLength(3);
    expect(detail?.payments[0]?.status).toBe("succeeded");
    expect(detail?.audit.some((entry) => entry.action === "reservation.confirmed")).toBe(true);

    let calendar = await loadRoomCalendar(
      { startDate: arrivalDay, days: 3 },
      { now: new Date(now.getTime() + 120_000) },
    );
    const roomCalendar = calendar.rooms.find((room) => room.id === fixture.roomIds[0]);
    expect(roomCalendar?.cells.map((cell) => cell.kind)).toEqual(["booked", "booked", "booked"]);
    expect(calendar.rooms.find((room) => room.id === fixture.roomIds[0])?.cells[0].guestName).toBe(
      "Calendar Guest",
    );

    await checkInReservation(
      { reservationId: hold.reservationId, actorUserId: receptionist.id },
      { now: new Date(now.getTime() + 3 * 60_000) },
    );
    const inHouseToday = await loadReceptionToday({
      now: new Date(now.getTime() + 4 * 60_000),
    });
    expect(inHouseToday.inHouse.some((item) => item.id === hold.reservationId)).toBe(true);
    expect(inHouseToday.arrivals.some((item) => item.id === hold.reservationId)).toBe(false);

    calendar = await loadRoomCalendar(
      { startDate: arrivalDay, days: 3 },
      { now: new Date(now.getTime() + 4 * 60_000) },
    );
    expect(
      calendar.rooms.find((room) => room.id === fixture.roomIds[0])?.cells[0].kind,
    ).toBe("in_house");

    const departureDay = await loadReceptionToday({
      now: new Date("2027-05-13T12:00:00.000Z"),
    });
    expect(departureDay.departures.some((item) => item.id === hold.reservationId)).toBe(true);
  });
});
