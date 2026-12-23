import { and, eq, inArray } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "@/db";
import {
  auditLogs,
  offers,
  rateRuleRates,
  rateRules,
  reservationNights,
  reservations,
  roomBlocks,
  roomOccupancy,
  roomTypeBaseRates,
  roomTypes,
  rooms,
  user as staffUser,
} from "@/db/schema";
import {
  createRoomBlock,
  releaseRoomBlock,
} from "@/modules/admin/blocks";
import {
  createRoom,
  createRoomType,
  setRoomActive,
  updateBaseRateMatrix,
  updateRoom,
  updateRoomType,
} from "@/modules/admin/inventory";
import {
  createAdminOffer,
  createAdminRateRule,
  deleteAdminOffer,
  deleteAdminRateRule,
  setAdminOfferActive,
  updateAdminOffer,
} from "@/modules/admin/pricing";
import {
  getStayDateReport,
  listActivityActions,
  listActivityLog,
} from "@/modules/admin/reports";
import { loadAdminInventory, loadAdminRoomBlocks } from "@/modules/admin/queries";
import { cancelReservationByStaff } from "@/modules/booking/cancellations";
import {
  BookingValidationError,
  RateRuleOverlapError,
  RoomBlockConflictError,
  RoomUnavailableError,
  StaffAuthorizationError,
} from "@/modules/booking/errors";
import { createBookingHold } from "@/modules/booking/holds";
import {
  checkInReservation,
  checkOutReservation,
  createPhoneBooking,
} from "@/modules/booking/staff-bookings";
import { quoteStay } from "@/modules/pricing/pricing";
import { getBookingSettings } from "@/modules/settings/service";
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

function roundPercent(numerator: number, denominator: number): number {
  return Math.round((numerator / denominator) * 10_000) / 100;
}

async function createPhoneStay(
  fixture: BookingTestFixture,
  overrides: Partial<Parameters<typeof createPhoneBooking>[0]> = {},
  now: Date = BASE_NOW,
) {
  const { receptionist } = await getSeedStaff();
  return createPhoneBooking(
    {
      actorUserId: receptionist.id,
      roomTypeId: fixture.roomTypeId,
      checkInDate: FUTURE_STAY.checkInDate,
      checkOutDate: FUTURE_STAY.checkOutDate,
      guestCount: 1,
      ...uniqueGuest(),
      ...overrides,
    },
    { now },
  );
}

describe("administrative authorization", () => {
  it("rejects receptionists, inactive staff and unknown actors inside admin services", async () => {
    const fixture = await useFixture({ roomLabels: ["AUTH1"] });
    const { receptionist } = await getSeedStaff();

    const inactiveId = `inactive-${fixture.suffix}`;
    await db.insert(staffUser).values({
      id: inactiveId,
      name: "Inactive Admin",
      email: `inactive-${fixture.suffix}@example.test`,
      role: "admin",
      active: false,
    });
    fixture.addCleanup(async () => {
      await db.delete(staffUser).where(eq(staffUser.id, inactiveId));
    });

    // Receptionist and unknown actors are rejected by every admin domain.
    for (const actorUserId of [receptionist.id, `missing-${fixture.suffix}`]) {
      await expect(
        updateBaseRateMatrix({
          actorUserId,
          roomTypeId: fixture.roomTypeId,
          rates: { 1: 120_000, 2: 180_000 },
        }),
      ).rejects.toBeInstanceOf(StaffAuthorizationError);

      await expect(
        createRoomBlock({
          actorUserId,
          roomId: fixture.rooms[0].id,
          startDate: "2031-08-01",
          endDate: "2031-08-03",
          reason: "Unauthorized block",
        }),
      ).rejects.toBeInstanceOf(StaffAuthorizationError);

      await expect(
        createAdminOffer({
          actorUserId,
          name: `Unauthorized Offer ${fixture.suffix}`,
          discountPercent: "10",
          minNights: 1,
          validFrom: "2099-01-01",
          validTo: "2099-12-31",
          active: true,
          roomTypeIds: [fixture.roomTypeId],
        }),
      ).rejects.toBeInstanceOf(StaffAuthorizationError);
    }

    await expect(
      createRoomType({
        actorUserId: inactiveId,
        name: `Inactive Type ${fixture.suffix}`,
        slug: `inactive-${fixture.suffix}`,
        description: "Should never exist",
        maxGuests: 1,
        amenities: [],
        sortOrder: 10,
        rates: { 1: 100_000 },
      }),
    ).rejects.toBeInstanceOf(StaffAuthorizationError);

    // Nothing was mutated and no audit rows were attributed to rejected actors.
    const [room] = await db
      .select({ active: rooms.active })
      .from(rooms)
      .where(eq(rooms.id, fixture.rooms[0].id));
    expect(room.active).toBe(true);

    const baseRateRows = await db
      .select({ guestCount: roomTypeBaseRates.guestCount, rate: roomTypeBaseRates.nightlyRateMinor })
      .from(roomTypeBaseRates)
      .where(eq(roomTypeBaseRates.roomTypeId, fixture.roomTypeId));
    expect(baseRateRows).toHaveLength(2);
    expect(baseRateRows.find((row) => row.guestCount === 1)?.rate).toBe(100_000);

    const createdOffers = await db
      .select({ id: offers.id })
      .from(offers)
      .where(eq(offers.name, `Unauthorized Offer ${fixture.suffix}`));
    expect(createdOffers).toHaveLength(0);

    const createdBlocks = await db
      .select({ id: roomBlocks.id })
      .from(roomBlocks)
      .where(eq(roomBlocks.roomId, fixture.rooms[0].id));
    expect(createdBlocks).toHaveLength(0);

    const [auditCount] = await db
      .select({ id: auditLogs.id })
      .from(auditLogs)
      .where(inArray(auditLogs.actorUserId, [receptionist.id, inactiveId]))
      .limit(1);
    expect(auditCount).toBeUndefined();
  });
});

describe("room types and base rate matrices", () => {
  it("validates matrices and slugs, guards guest-limit reductions and preserves snapshots", async () => {
    const fixture = await useFixture({
      roomLabels: ["RT1"],
      baseRates: { 1: 100_000, 2: 160_000 },
    });
    const { admin } = await getSeedStaff();

    // Incomplete matrices are rejected before any row is inserted.
    await expect(
      createRoomType({
        actorUserId: admin.id,
        name: `Incomplete ${fixture.suffix}`,
        slug: `incomplete-${fixture.suffix}`,
        description: "Missing guest count two",
        maxGuests: 2,
        amenities: [],
        sortOrder: 20,
        rates: { 1: 90_000 },
      }),
    ).rejects.toBeInstanceOf(BookingValidationError);

    // Duplicate slugs fail on the database unique index path.
    await expect(
      createRoomType({
        actorUserId: admin.id,
        name: `Duplicate Slug ${fixture.suffix}`,
        slug: fixture.roomTypeSlug,
        description: "Duplicate slug",
        maxGuests: 1,
        amenities: [],
        sortOrder: 20,
        rates: { 1: 90_000 },
      }),
    ).rejects.toBeInstanceOf(BookingValidationError);

    const created = await createRoomType({
      actorUserId: admin.id,
      name: `Garden Suite ${fixture.suffix}`,
      slug: `garden-${fixture.suffix}`,
      description: "Admin-created suite",
      maxGuests: 3,
      amenities: ["Garden", "Bath", "Garden"],
      sortOrder: 21,
      active: true,
      rates: { 1: 90_000, 2: 140_000, 3: 190_000 },
    });
    fixture.trackEntityId(created.roomTypeId);
    fixture.addCleanup(async () => {
      await db.delete(roomTypeBaseRates).where(eq(roomTypeBaseRates.roomTypeId, created.roomTypeId));
      await db.delete(roomTypes).where(eq(roomTypes.id, created.roomTypeId));
    });
    expect(created.baseRates).toEqual({ 1: 90_000, 2: 140_000, 3: 190_000 });
    expect(created.amenities).toEqual(["Garden", "Bath"]);

    const createdBaseRows = await db
      .select({ guestCount: roomTypeBaseRates.guestCount })
      .from(roomTypeBaseRates)
      .where(eq(roomTypeBaseRates.roomTypeId, created.roomTypeId));
    expect(createdBaseRows.map((row) => row.guestCount).sort()).toEqual([1, 2, 3]);

    const [createdAudit] = await db
      .select({ action: auditLogs.action, actorUserId: auditLogs.actorUserId })
      .from(auditLogs)
      .where(eq(auditLogs.entityId, created.roomTypeId));
    expect(createdAudit).toMatchObject({
      action: "catalog.room_type_created",
      actorUserId: admin.id,
    });

    // Book a stay, then change rates: the reservation night snapshots stay frozen.
    const booking = await createPhoneStay(fixture, { guestCount: 2 });

    await updateBaseRateMatrix({
      actorUserId: admin.id,
      roomTypeId: fixture.roomTypeId,
      rates: { 1: 110_000, 2: 175_000 },
    });

    const snapshotNights = await db
      .select()
      .from(reservationNights)
      .where(eq(reservationNights.reservationId, booking.reservationId));
    expect(snapshotNights).toHaveLength(3);
    for (const night of snapshotNights) {
      expect(night).toMatchObject({
        guestCount: 2,
        baseRateMinor: 160_000,
        discountMinor: 0,
        netRateMinor: 160_000,
      });
    }

    // Lowering max guests below an active reservation's guest count is blocked.
    await expect(
      updateRoomType({
        actorUserId: admin.id,
        roomTypeId: fixture.roomTypeId,
        name: `Test Room Type ${fixture.suffix}`,
        slug: fixture.roomTypeSlug,
        description: `Isolated test fixture ${fixture.suffix}`,
        maxGuests: 1,
        amenities: [],
        sortOrder: 9999,
        active: true,
        rates: { 1: 125_000 },
      }),
    ).rejects.toBeInstanceOf(BookingValidationError);

    const [stillTwo] = await db
      .select({ maxGuests: roomTypes.maxGuests })
      .from(roomTypes)
      .where(eq(roomTypes.id, fixture.roomTypeId));
    expect(stillTwo.maxGuests).toBe(2);

    // Raising the limit with a complete matrix succeeds; old reservation rows remain unchanged.
    const updated = await updateRoomType({
      actorUserId: admin.id,
      roomTypeId: fixture.roomTypeId,
      name: `Test Room Type ${fixture.suffix}`,
      slug: fixture.roomTypeSlug,
      description: `Isolated test fixture ${fixture.suffix}`,
      maxGuests: 3,
      amenities: ["Quiet"],
      sortOrder: 9999,
      active: true,
      rates: { 1: 120_000, 2: 185_000, 3: 240_000 },
    });
    expect(updated.baseRates).toEqual({ 1: 120_000, 2: 185_000, 3: 240_000 });

    const afterSnapshotNights = await db
      .select({ baseRateMinor: reservationNights.baseRateMinor, netRateMinor: reservationNights.netRateMinor })
      .from(reservationNights)
      .where(eq(reservationNights.reservationId, booking.reservationId));
    expect(afterSnapshotNights).toHaveLength(3);
    expect(afterSnapshotNights.every((night) => night.baseRateMinor === 160_000 && night.netRateMinor === 160_000)).toBe(true);

    const updatedAudit = await db
      .select({ action: auditLogs.action })
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.entityId, fixture.roomTypeId),
          eq(auditLogs.action, "catalog.room_type_updated"),
        ),
      );
    expect(updatedAudit.length).toBeGreaterThanOrEqual(1);
  });
});

describe("rate rules", () => {
  it("enforces non-overlap, allows adjacent ranges, serialises concurrent creations and audits deletion", async () => {
    const fixture = await useFixture({ roomLabels: ["RR1"] });
    const { admin } = await getSeedStaff();

    const first = await createAdminRateRule({
      actorUserId: admin.id,
      roomTypeId: fixture.roomTypeId,
      label: "Early May",
      startDate: "2031-05-01",
      endDate: "2031-05-05",
      rates: { 1: 110_000, 2: 170_000 },
    });
    expect(first.rates).toEqual({ 1: 110_000, 2: 170_000 });

    // Touching boundary [May 5, May 8) is not an overlap for half-open ranges.
    const second = await createAdminRateRule({
      actorUserId: admin.id,
      roomTypeId: fixture.roomTypeId,
      label: "Late May",
      startDate: "2031-05-05",
      endDate: "2031-05-08",
      rates: { 1: 115_000, 2: 175_000 },
    });
    fixture.trackEntityId(second.id);

    await expect(
      createAdminRateRule({
        actorUserId: admin.id,
        roomTypeId: fixture.roomTypeId,
        label: "Overlapping",
        startDate: "2031-05-04",
        endDate: "2031-05-07",
        rates: { 1: 120_000, 2: 180_000 },
      }),
    ).rejects.toBeInstanceOf(RateRuleOverlapError);

    await deleteAdminRateRule({ actorUserId: admin.id, rateRuleId: second.id });
    const deletedRuleRows = await db
      .select({ id: rateRules.id })
      .from(rateRules)
      .where(eq(rateRules.id, second.id));
    expect(deletedRuleRows).toHaveLength(0);
    const deletedRateRows = await db
      .select({ guestCount: rateRuleRates.guestCount })
      .from(rateRuleRates)
      .where(eq(rateRuleRates.rateRuleId, second.id));
    expect(deletedRateRows).toHaveLength(0);

    const [deleteAudit] = await db
      .select({ action: auditLogs.action, entityId: auditLogs.entityId })
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.entityId, second.id),
          eq(auditLogs.action, "pricing.rate_rule_deleted"),
        ),
      )
      .limit(1);
    expect(deleteAudit?.action).toBe("pricing.rate_rule_deleted");

    // Two overlapping ranges submitted together: the room-type lock serialises them.
    const outcomes = await Promise.allSettled([
      createAdminRateRule({
        actorUserId: admin.id,
        roomTypeId: fixture.roomTypeId,
        label: "Concurrent A",
        startDate: "2031-06-01",
        endDate: "2031-06-03",
        rates: { 1: 121_000, 2: 181_000 },
      }),
      createAdminRateRule({
        actorUserId: admin.id,
        roomTypeId: fixture.roomTypeId,
        label: "Concurrent B",
        startDate: "2031-06-02",
        endDate: "2031-06-04",
        rates: { 1: 122_000, 2: 182_000 },
      }),
    ]);
    const fulfilled = outcomes.filter((outcome) => outcome.status === "fulfilled");
    const rejected = outcomes.filter((outcome) => outcome.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(RateRuleOverlapError);

    const juneRules = await db
      .select({ id: rateRules.id })
      .from(rateRules)
      .where(
        and(
          eq(rateRules.roomTypeId, fixture.roomTypeId),
          inArray(rateRules.label, ["Concurrent A", "Concurrent B"]),
        ),
      );
    expect(juneRules).toHaveLength(1);
  });
});

describe("offers", () => {
  it("validates offer fields, applies only the single best offer, and preserves reservation snapshots", async () => {
    const fixture = await useFixture({
      roomLabels: ["OF1"],
      baseRates: { 1: 100_000, 2: 160_000 },
    });
    const { admin } = await getSeedStaff();
    const baseOffer = {
      actorUserId: admin.id,
      description: "Test offer",
      minNights: 2,
      validFrom: "2099-01-01",
      validTo: "2099-12-31",
      active: true,
      roomTypeIds: [fixture.roomTypeId],
    };

    await expect(
      createAdminOffer({
        ...baseOffer,
        name: `Bad Discount ${fixture.suffix}`,
        discountPercent: "100.01",
      }),
    ).rejects.toBeInstanceOf(BookingValidationError);
    await expect(
      createAdminOffer({
        ...baseOffer,
        name: `Bad Min Nights ${fixture.suffix}`,
        discountPercent: "10",
        minNights: 0,
      }),
    ).rejects.toBeInstanceOf(BookingValidationError);
    await expect(
      createAdminOffer({
        ...baseOffer,
        name: `Bad Window ${fixture.suffix}`,
        discountPercent: "10",
        validFrom: "2099-12-31",
        validTo: "2099-01-01",
      }),
    ).rejects.toBeInstanceOf(BookingValidationError);
    await expect(
      createAdminOffer({
        ...baseOffer,
        name: `No Types ${fixture.suffix}`,
        discountPercent: "10",
        roomTypeIds: [],
      }),
    ).rejects.toBeInstanceOf(BookingValidationError);

    const offerAName = `Offer A ${fixture.suffix}`;
    const offerBName = `Offer B ${fixture.suffix}`;
    const offerA = await createAdminOffer({
      ...baseOffer,
      name: offerAName,
      discountPercent: "10",
      minNights: 2,
    });
    const offerB = await createAdminOffer({
      ...baseOffer,
      name: offerBName,
      discountPercent: "15",
      minNights: 3,
    });
    fixture.trackEntityId(offerA.offerId);
    fixture.trackEntityId(offerB.offerId);

    const bookingSettings = await getBookingSettings(db);
    const threeNightQuote = await quoteStay(db, {
      roomTypeId: fixture.roomTypeId,
      guestCount: 2,
      checkInDate: FUTURE_STAY.checkInDate,
      checkOutDate: FUTURE_STAY.checkOutDate,
      bookingSettings,
    });
    expect(threeNightQuote.appliedOffer?.id).toBe(offerB.offerId);
    expect(threeNightQuote.appliedOffer?.name).toBe(offerBName);
    expect(threeNightQuote.discountMinor).toBe(3 * 24_000);
    for (const night of threeNightQuote.nights) {
      expect(night).toMatchObject({
        offerId: offerB.offerId,
        offerName: offerBName,
        discountMinor: 24_000,
        netRateMinor: 136_000,
      });
    }

    const twoNightQuote = await quoteStay(db, {
      roomTypeId: fixture.roomTypeId,
      guestCount: 2,
      checkInDate: "2099-05-10",
      checkOutDate: "2099-05-12",
      bookingSettings,
    });
    expect(twoNightQuote.appliedOffer?.id).toBe(offerA.offerId);
    expect(twoNightQuote.discountMinor).toBe(2 * 16_000);

    // Booking captures the currently best offer snapshot.
    const booking = await createPhoneStay(fixture, { guestCount: 2 });
    expect(booking.totalMinor).toBe(480_000 - 72_000);

    const [beforeUpdateReservation] = await db
      .select({ offerId: reservations.offerId, offerName: reservations.offerName, discountMinor: reservations.discountMinor })
      .from(reservations)
      .where(eq(reservations.id, booking.reservationId));
    expect(beforeUpdateReservation).toMatchObject({
      offerId: offerB.offerId,
      offerName: offerBName,
      discountMinor: 72_000,
    });

    // Editing and deactivating the offer later never rewrites that reservation.
    const renamedB = `Offer B Renamed ${fixture.suffix}`;
    await updateAdminOffer({
      actorUserId: admin.id,
      offerId: offerB.offerId,
      name: renamedB,
      description: "Updated offer",
      discountPercent: "25",
      minNights: 3,
      validFrom: "2099-01-01",
      validTo: "2099-12-31",
      active: true,
      roomTypeIds: [fixture.roomTypeId],
    });

    const [afterUpdateReservation] = await db
      .select({ offerId: reservations.offerId, offerName: reservations.offerName, discountMinor: reservations.discountMinor })
      .from(reservations)
      .where(eq(reservations.id, booking.reservationId));
    expect(afterUpdateReservation).toEqual(beforeUpdateReservation);

    const afterUpdateNights = await db
      .select()
      .from(reservationNights)
      .where(eq(reservationNights.reservationId, booking.reservationId));
    expect(afterUpdateNights).toHaveLength(3);
    for (const night of afterUpdateNights) {
      expect(night).toMatchObject({
        baseRateMinor: 160_000,
        discountMinor: 24_000,
        netRateMinor: 136_000,
        offerId: offerB.offerId,
        offerName: offerBName,
      });
    }

    const updatedQuote = await quoteStay(db, {
      roomTypeId: fixture.roomTypeId,
      guestCount: 2,
      checkInDate: FUTURE_STAY.checkInDate,
      checkOutDate: FUTURE_STAY.checkOutDate,
      bookingSettings,
    });
    expect(updatedQuote.appliedOffer).toMatchObject({ id: offerB.offerId, name: renamedB });
    expect(updatedQuote.discountMinor).toBe(3 * 40_000);

    await setAdminOfferActive({ actorUserId: admin.id, offerId: offerB.offerId, active: false });
    const fallbackQuote = await quoteStay(db, {
      roomTypeId: fixture.roomTypeId,
      guestCount: 2,
      checkInDate: FUTURE_STAY.checkInDate,
      checkOutDate: FUTURE_STAY.checkOutDate,
      bookingSettings,
    });
    expect(fallbackQuote.appliedOffer?.id).toBe(offerA.offerId);
    expect(fallbackQuote.discountMinor).toBe(3 * 16_000);

    await setAdminOfferActive({ actorUserId: admin.id, offerId: offerA.offerId, active: false });
    const noOfferQuote = await quoteStay(db, {
      roomTypeId: fixture.roomTypeId,
      guestCount: 2,
      checkInDate: FUTURE_STAY.checkInDate,
      checkOutDate: FUTURE_STAY.checkOutDate,
      bookingSettings,
    });
    expect(noOfferQuote.appliedOffer).toBeNull();
    expect(noOfferQuote.discountMinor).toBe(0);

    await deleteAdminOffer({ actorUserId: admin.id, offerId: offerB.offerId });
    const deletedOfferRows = await db
      .select({ id: offers.id })
      .from(offers)
      .where(eq(offers.id, offerB.offerId));
    expect(deletedOfferRows).toHaveLength(0);

    const auditActions = await db
      .select({ action: auditLogs.action })
      .from(auditLogs)
      .where(eq(auditLogs.entityId, offerB.offerId));
    expect(auditActions.map((row) => row.action)).toEqual(
      expect.arrayContaining(["offer.created", "offer.updated", "offer.deleted"]),
    );
  });
});

describe("physical rooms", () => {
  it("enforces unique labels, guards room-type changes with history and keeps reservations valid on deactivation", async () => {
    const fixture = await useFixture({ roomLabels: ["RM1"] });
    const { admin } = await getSeedStaff();

    const newLabel = `RM2-${fixture.suffix}`;
    const created = await createRoom({
      actorUserId: admin.id,
      roomTypeId: fixture.roomTypeId,
      label: newLabel,
      notes: "Garden-facing",
      active: true,
    });
    fixture.trackEntityId(created.roomId);
    fixture.addCleanup(async () => {
      await db.delete(roomOccupancy).where(eq(roomOccupancy.roomId, created.roomId));
      await db.delete(rooms).where(eq(rooms.id, created.roomId));
    });
    expect(created).toMatchObject({ roomTypeId: fixture.roomTypeId, label: newLabel, active: true });

    await expect(
      createRoom({
        actorUserId: admin.id,
        roomTypeId: fixture.roomTypeId,
        label: newLabel,
        active: true,
      }),
    ).rejects.toBeInstanceOf(BookingValidationError);

    // A room with no history may move between room types.
    const [unrelatedRoomType] = await db
      .select({ id: roomTypes.id })
      .from(roomTypes)
      .where(eq(roomTypes.active, true))
      .limit(10)
      .then((rows) => rows.filter((row) => row.id !== fixture.roomTypeId));
    expect(unrelatedRoomType).toBeTruthy();

    await updateRoom({
      actorUserId: admin.id,
      roomId: created.roomId,
      roomTypeId: unrelatedRoomType.id,
      label: `${newLabel}-MOVED`,
      notes: "Type change allowed before history",
      active: true,
    });
    const [moved] = await db
      .select({ roomTypeId: rooms.roomTypeId, label: rooms.label })
      .from(rooms)
      .where(eq(rooms.id, created.roomId));
    expect(moved).toEqual({ roomTypeId: unrelatedRoomType.id, label: `${newLabel}-MOVED` });

    // Move it back so the room remains part of the isolated fixture.
    await updateRoom({
      actorUserId: admin.id,
      roomId: created.roomId,
      roomTypeId: fixture.roomTypeId,
      label: `${newLabel}-HOME`,
      notes: null,
      active: false,
    });

    const booking = await createPhoneStay(fixture, {
      roomId: fixture.rooms[0].id,
      guestCount: 1,
    });

    await expect(
      updateRoom({
        actorUserId: admin.id,
        roomId: fixture.rooms[0].id,
        roomTypeId: unrelatedRoomType.id,
        label: fixture.rooms[0].label,
        active: true,
      }),
    ).rejects.toBeInstanceOf(BookingValidationError);

    const [unchangedRoom] = await db
      .select({ roomTypeId: rooms.roomTypeId, label: rooms.label })
      .from(rooms)
      .where(eq(rooms.id, fixture.rooms[0].id));
    expect(unchangedRoom).toEqual({
      roomTypeId: fixture.roomTypeId,
      label: fixture.rooms[0].label,
    });

    await setRoomActive({ actorUserId: admin.id, roomId: fixture.rooms[0].id, active: false });
    const [inactiveRoom] = await db
      .select({ active: rooms.active })
      .from(rooms)
      .where(eq(rooms.id, fixture.rooms[0].id));
    expect(inactiveRoom.active).toBe(false);

    const [reservation] = await db
      .select({ status: reservations.status, roomId: reservations.roomId })
      .from(reservations)
      .where(eq(reservations.id, booking.reservationId));
    expect(reservation).toEqual({ status: "confirmed", roomId: fixture.rooms[0].id });

    const occupancy = await db
      .select({ stayDate: roomOccupancy.stayDate })
      .from(roomOccupancy)
      .where(eq(roomOccupancy.reservationId, booking.reservationId));
    expect(occupancy).toHaveLength(3);

    const adminInventory = await loadAdminInventory();
    const adminType = adminInventory.roomTypes.find((type) => type.id === fixture.roomTypeId);
    expect(adminType?.rooms.map((room) => room.id)).toEqual(
      expect.arrayContaining([fixture.rooms[0].id, created.roomId]),
    );
    expect(adminType?.rooms.find((room) => room.id === created.roomId)).toMatchObject({
      label: `${newLabel}-HOME`,
      active: false,
    });

    const auditRows = await db
      .select({ action: auditLogs.action })
      .from(auditLogs)
      .where(eq(auditLogs.entityId, fixture.rooms[0].id));
    expect(auditRows.map((row) => row.action)).toEqual(
      expect.arrayContaining(["catalog.room_updated"]),
    );
  });
});

describe("room blocks", () => {
  it("materialises block occupancy, rejects overlaps with reservations or blocks and releases only block nights", async () => {
    const fixture = await useFixture({ roomLabels: ["BLK1", "BLK2"] });
    const { admin } = await getSeedStaff();

    const reservation = await createPhoneStay(fixture, {
      roomId: fixture.rooms[0].id,
      checkInDate: "2031-06-10",
      checkOutDate: "2031-06-12",
      guestCount: 1,
    });

    await expect(
      createRoomBlock({
        actorUserId: admin.id,
        roomId: fixture.rooms[0].id,
        startDate: "2031-06-11",
        endDate: "2031-06-14",
        reason: "Maintenance over reservation",
      }),
    ).rejects.toBeInstanceOf(RoomBlockConflictError);

    const block = await createRoomBlock({
      actorUserId: admin.id,
      roomId: fixture.rooms[1].id,
      startDate: "2031-06-11",
      endDate: "2031-06-14",
      reason: "Deep clean",
    });
    fixture.trackEntityId(block.blockId);
    expect(block.nights).toBe(3);

    const blockOccupancy = await db
      .select({ stayDate: roomOccupancy.stayDate })
      .from(roomOccupancy)
      .where(eq(roomOccupancy.roomBlockId, block.blockId));
    expect(blockOccupancy.map((row) => row.stayDate)).toEqual([
      "2031-06-11",
      "2031-06-12",
      "2031-06-13",
    ]);

    const adminBlocks = await loadAdminRoomBlocks();
    expect(adminBlocks.find((item) => item.id === block.blockId)).toMatchObject({
      roomId: fixture.rooms[1].id,
      roomLabel: fixture.rooms[1].label,
      reason: "Deep clean",
    });

    await expect(
      createRoomBlock({
        actorUserId: admin.id,
        roomId: fixture.rooms[1].id,
        startDate: "2031-06-13",
        endDate: "2031-06-15",
        reason: "Second overlapping block",
      }),
    ).rejects.toBeInstanceOf(RoomBlockConflictError);

    // Cannot book a blocked room-night through the normal booking kernel.
    await expect(
      createPhoneStay(fixture, {
        roomId: fixture.rooms[1].id,
        checkInDate: "2031-06-12",
        checkOutDate: "2031-06-13",
        guestCount: 1,
      }),
    ).rejects.toBeInstanceOf(RoomUnavailableError);

    const released = await releaseRoomBlock({ actorUserId: admin.id, blockId: block.blockId });
    expect(released.releasedNights).toBe(3);

    const remainingBlockRows = await db
      .select({ id: roomBlocks.id })
      .from(roomBlocks)
      .where(eq(roomBlocks.id, block.blockId));
    expect(remainingBlockRows).toHaveLength(0);
    const remainingBlockOccupancy = await db
      .select({ stayDate: roomOccupancy.stayDate })
      .from(roomOccupancy)
      .where(eq(roomOccupancy.roomBlockId, block.blockId));
    expect(remainingBlockOccupancy).toHaveLength(0);

    // Reservation-owned nights survive block creation, conflicts and release untouched.
    const reservationOccupancy = await db
      .select({ roomId: roomOccupancy.roomId, stayDate: roomOccupancy.stayDate })
      .from(roomOccupancy)
      .where(eq(roomOccupancy.reservationId, reservation.reservationId));
    expect(reservationOccupancy).toHaveLength(2);
    expect(reservationOccupancy.every((row) => row.roomId === fixture.rooms[0].id)).toBe(true);

    const [reservationRow] = await db
      .select({ status: reservations.status })
      .from(reservations)
      .where(eq(reservations.id, reservation.reservationId));
    expect(reservationRow.status).toBe("confirmed");

    const blockAudit = await db
      .select({ action: auditLogs.action })
      .from(auditLogs)
      .where(eq(auditLogs.entityId, block.blockId));
    expect(blockAudit.map((row) => row.action)).toEqual(
      expect.arrayContaining(["room_block.created", "room_block.released"]),
    );
  });

  it("serialises a concurrently submitted block and phone booking so only one owns the nights", async () => {
    const fixture = await useFixture({ roomLabels: ["RACE1"] });
    const { admin } = await getSeedStaff();

    const outcomes = await Promise.allSettled([
      createRoomBlock({
        actorUserId: admin.id,
        roomId: fixture.rooms[0].id,
        startDate: "2031-07-10",
        endDate: "2031-07-12",
        reason: "Concurrent block",
      }),
      createPhoneStay(fixture, {
        roomId: fixture.rooms[0].id,
        checkInDate: "2031-07-10",
        checkOutDate: "2031-07-12",
        guestCount: 1,
      }),
    ]);

    const fulfilled = outcomes.filter((outcome) => outcome.status === "fulfilled");
    const rejected = outcomes.filter((outcome) => outcome.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const reason = (rejected[0] as PromiseRejectedResult).reason;
    expect(
      reason instanceof RoomBlockConflictError || reason instanceof RoomUnavailableError,
    ).toBe(true);

    const occupancy = await db
      .select({ reservationId: roomOccupancy.reservationId, roomBlockId: roomOccupancy.roomBlockId })
      .from(roomOccupancy)
      .where(
        and(
          eq(roomOccupancy.roomId, fixture.rooms[0].id),
          inArray(roomOccupancy.stayDate, ["2031-07-10", "2031-07-11"]),
        ),
      );
    expect(occupancy).toHaveLength(2);
    const bothReservation = occupancy.every((row) => row.reservationId !== null && row.roomBlockId === null);
    const bothBlock = occupancy.every((row) => row.reservationId === null && row.roomBlockId !== null);
    expect(bothReservation || bothBlock).toBe(true);

    if (bothReservation) {
      const blockRows = await db
        .select({ id: roomBlocks.id })
        .from(roomBlocks)
        .where(eq(roomBlocks.roomId, fixture.rooms[0].id));
      expect(blockRows).toHaveLength(0);
    } else {
      const reservationRows = await db
        .select({ id: reservations.id })
        .from(reservations)
        .where(eq(reservations.roomId, fixture.rooms[0].id));
      expect(reservationRows).toHaveLength(0);
    }
  });
});

describe("stay-date reports", () => {
  it("reports booked nights and net revenue per stay date while excluding pending, cancelled and blocked nights", async () => {
    const fixture = await useFixture({
      roomLabels: ["RPT1", "RPT2", "RPT3"],
      baseRates: { 1: 100_000, 2: 160_000 },
    });
    const { admin, receptionist } = await getSeedStaff();

    // 2 nights x 100,000 = 200,000 net on RPT1 (confirmed).
    const confirmed = await createPhoneStay(fixture, {
      roomId: fixture.rooms[0].id,
      checkInDate: "2031-04-10",
      checkOutDate: "2031-04-12",
      guestCount: 1,
    });

    // 2 nights x 160,000 = 320,000 net on RPT2 (checked in, then checked out).
    const checkedOut = await createPhoneStay(fixture, {
      roomId: fixture.rooms[1].id,
      checkInDate: "2031-04-11",
      checkOutDate: "2031-04-13",
      guestCount: 2,
    });
    await checkInReservation({ reservationId: checkedOut.reservationId, actorUserId: receptionist.id });
    await checkOutReservation({ reservationId: checkedOut.reservationId, actorUserId: receptionist.id });

    // Pending payment hold on RPT1 for the night of April 12; must be excluded.
    const hold = await createBookingHold(
      {
        roomTypeId: fixture.roomTypeId,
        checkInDate: "2031-04-12",
        checkOutDate: "2031-04-13",
        guestCount: 1,
        ...uniqueGuest(),
      },
      { now: BASE_NOW },
    );
    expect(hold.status).toBe("pending_payment");

    // Cancelled confirmed stay on RPT2 for April 10; must be excluded.
    const cancelled = await createPhoneStay(fixture, {
      roomId: fixture.rooms[1].id,
      checkInDate: "2031-04-10",
      checkOutDate: "2031-04-11",
      guestCount: 1,
    });
    await cancelReservationByStaff(
      {
        reservationId: cancelled.reservationId,
        actorUserId: admin.id,
        staffReason: "Report exclusion test cancellation",
        refundDecision: "none",
        refundAmountMinor: 0,
      },
      { now: BASE_NOW },
    );

    // Blocked RPT3 nights on April 11 and 12; reported separately from bookings.
    const block = await createRoomBlock({
      actorUserId: admin.id,
      roomId: fixture.rooms[2].id,
      startDate: "2031-04-11",
      endDate: "2031-04-13",
      reason: "Report block",
    });

    const report = await getStayDateReport({
      startDate: "2031-04-10",
      endDate: "2031-04-13",
    });

    expect(report).toMatchObject({
      startDate: "2031-04-10",
      endDate: "2031-04-13",
      nights: 3,
      bookedRoomNights: 4,
      blockedRoomNights: 2,
      reservationCount: 2,
      netRoomRevenueMinor: 520_000,
      averageNetNightlyRateMinor: 130_000,
    });
    expect(report.totalRoomNights).toBe(report.roomCount * 3);
    expect(report.roomCount).toBeGreaterThanOrEqual(3);
    expect(report.occupancyPercent).toBe(roundPercent(4, report.totalRoomNights));

    expect(report.daily).toEqual([
      {
        stayDate: "2031-04-10",
        bookedRoomNights: 1,
        blockedRoomNights: 0,
        occupancyPercent: roundPercent(1, report.roomCount),
        netRoomRevenueMinor: 100_000,
      },
      {
        stayDate: "2031-04-11",
        bookedRoomNights: 2,
        blockedRoomNights: 1,
        occupancyPercent: roundPercent(2, report.roomCount),
        netRoomRevenueMinor: 260_000,
      },
      {
        stayDate: "2031-04-12",
        bookedRoomNights: 1,
        blockedRoomNights: 1,
        occupancyPercent: roundPercent(1, report.roomCount),
        netRoomRevenueMinor: 160_000,
      },
    ]);

    // Confirmed and checked-out rows remain present; block is still active too.
    const [confirmedRow] = await db
      .select({ status: reservations.status })
      .from(reservations)
      .where(eq(reservations.id, confirmed.reservationId));
    expect(confirmedRow.status).toBe("confirmed");
    const [checkedOutRow] = await db
      .select({ status: reservations.status })
      .from(reservations)
      .where(eq(reservations.id, checkedOut.reservationId));
    expect(checkedOutRow.status).toBe("checked_out");

    await expect(
      getStayDateReport({ startDate: "2031-04-13", endDate: "2031-04-13" }),
    ).rejects.toBeInstanceOf(BookingValidationError);
    await expect(
      getStayDateReport({ startDate: "2031-04-10", endDate: "2032-05-01" }),
    ).rejects.toBeInstanceOf(BookingValidationError);

    fixture.trackEntityId(block.blockId);
  });
});

describe("administrative activity log", () => {
  it("orders entries newest-first, filters by action and text, and attributes actors", async () => {
    const fixture = await useFixture({ roomLabels: ["LOG1"] });
    const { admin, receptionist } = await getSeedStaff();
    const adminName = await db
      .select({ name: staffUser.name, email: staffUser.email })
      .from(staffUser)
      .where(eq(staffUser.id, admin.id))
      .then((rows) => rows[0]);
    const receptionistName = await db
      .select({ name: staffUser.name, email: staffUser.email })
      .from(staffUser)
      .where(eq(staffUser.id, receptionist.id))
      .then((rows) => rows[0]);

    const t1 = new Date("2027-01-01T10:00:00.000Z");
    const t2 = new Date("2027-01-01T10:05:00.000Z");
    const t3 = new Date("2027-01-01T10:10:00.000Z");

    await updateBaseRateMatrix(
      {
        actorUserId: admin.id,
        roomTypeId: fixture.roomTypeId,
        rates: { 1: 105_000, 2: 165_000 },
      },
      { now: t1 },
    );
    const booking = await createPhoneStay(
      fixture,
      { guestCount: 1, checkInDate: FUTURE_STAY.checkInDate, checkOutDate: FUTURE_STAY.checkOutDate },
      t2,
    );
    await createAdminOffer(
      {
        actorUserId: admin.id,
        name: `Activity Offer ${fixture.suffix}`,
        description: "Activity log test",
        discountPercent: "12",
        minNights: 1,
        validFrom: "2099-01-01",
        validTo: "2099-12-31",
        active: true,
        roomTypeIds: [fixture.roomTypeId],
      },
      { now: t3 },
    );

    const filtered = await listActivityLog({ q: fixture.suffix });
    expect(filtered).toHaveLength(2);
    expect(filtered.map((entry) => entry.action)).toEqual([
      "offer.created",
      "pricing.base_rates_updated",
    ]);
    expect(filtered[0]).toMatchObject({
      actorType: "staff",
      actorName: adminName.name,
      actorEmail: adminName.email,
      entityType: "offer",
    });
    expect(filtered[0].summary).toContain(`Activity Offer ${fixture.suffix}`);
    expect(filtered[1]).toMatchObject({
      actorType: "staff",
      actorName: adminName.name,
      actorEmail: adminName.email,
      entityType: "room_type",
      entityId: fixture.roomTypeId,
    });
    expect(filtered[1].metadata).toMatchObject({
      roomTypeId: fixture.roomTypeId,
      before: { 1: 100_000, 2: 160_000 },
      after: { 1: 105_000, 2: 165_000 },
    });

    const limited = await listActivityLog({ q: fixture.suffix, limit: 1 });
    expect(limited).toHaveLength(1);
    expect(limited[0].action).toBe("offer.created");

    const actionOnly = await listActivityLog({
      q: fixture.suffix,
      action: "pricing.base_rates_updated",
    });
    expect(actionOnly).toHaveLength(1);
    expect(actionOnly[0].entityId).toBe(fixture.roomTypeId);

    const phoneEntries = await listActivityLog({
      q: booking.reference,
      action: "reservation.phone_created",
    });
    expect(phoneEntries).toHaveLength(1);
    expect(phoneEntries[0]).toMatchObject({
      actorType: "staff",
      actorName: receptionistName.name,
      actorEmail: receptionistName.email,
      entityType: "reservation",
      entityId: booking.reservationId,
      reservationId: booking.reservationId,
    });
    expect(phoneEntries[0].metadata).toMatchObject({
      reference: booking.reference,
      source: "phone",
    });

    const noMatch = await listActivityLog({ q: `${fixture.suffix}-does-not-exist` });
    expect(noMatch).toHaveLength(0);

    const actions = await listActivityActions();
    expect(actions).toEqual(expect.arrayContaining([
      "offer.created",
      "pricing.base_rates_updated",
      "reservation.phone_created",
    ]));
    expect(actions).toEqual([...actions].sort());
  });
});
