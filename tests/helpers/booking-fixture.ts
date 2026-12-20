import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";

export const BASE_NOW = new Date("2026-12-20T10:00:00.000Z");
export const HOLD_MS = 15 * 60_000;

export const FUTURE_STAY = {
  checkInDate: "2099-05-10",
  checkOutDate: "2099-05-13",
} as const;

export type FixtureRule = {
  label: string;
  startDate: string;
  endDate: string;
  rates: Record<number, number>;
};

export type FixtureOffer = {
  name?: string;
  discountPercent: string;
  minNights: number;
  validFrom: string;
  validTo: string;
  active?: boolean;
  attachToRoomType?: boolean;
};

export type FixtureOptions = {
  maxGuests?: number;
  baseRates?: Record<number, number>;
  roomLabels?: string[];
  rules?: FixtureRule[];
  offers?: FixtureOffer[];
};

export type BookingTestFixture = {
  suffix: string;
  roomTypeId: string;
  roomTypeSlug: string;
  roomIds: string[];
  rooms: Array<{ id: string; label: string }>;
  offers: Array<{ id: string; name: string }>;
  cleanup: () => Promise<void>;
};

export function uniqueGuest(overrides: Partial<{
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  specialRequests: string | null;
}> = {}) {
  const suffix = randomUUID().slice(0, 8);
  return {
    guestName: `Test Guest ${suffix}`,
    guestEmail: `guest-${suffix}@example.test`,
    guestPhone: "+20 100 000 0000",
    specialRequests: null,
    ...overrides,
  };
}

export async function createBookingFixture(
  options: FixtureOptions = {},
): Promise<BookingTestFixture> {
  const suffix = randomUUID().slice(0, 8);
  const roomTypeId = randomUUID();
  const maxGuests = options.maxGuests ?? 2;
  const baseRates = options.baseRates ?? { 1: 100_000, 2: 160_000 };
  const roomLabels = options.roomLabels ?? [`T${suffix}-1`];
  const roomTypeSlug = `test-${suffix}`;
  const roomTypeName = `Test Room Type ${suffix}`;

  await db.insert(schema.roomTypes).values({
    id: roomTypeId,
    slug: roomTypeSlug,
    name: roomTypeName,
    description: `Isolated test fixture ${suffix}`,
    maxGuests,
    amenities: [],
    active: true,
    sortOrder: 9999,
  });

  for (let guestCount = 1; guestCount <= maxGuests; guestCount += 1) {
    const nightlyRateMinor = baseRates[guestCount];
    if (nightlyRateMinor === undefined) {
      throw new Error(`Fixture baseRates missing guest count ${guestCount}`);
    }
    await db.insert(schema.roomTypeBaseRates).values({
      roomTypeId,
      guestCount,
      nightlyRateMinor,
    });
  }

  const rooms: Array<{ id: string; label: string }> = [];
  for (const label of roomLabels) {
    const id = randomUUID();
    await db.insert(schema.rooms).values({ id, roomTypeId, label, active: true });
    rooms.push({ id, label });
  }

  for (const rule of options.rules ?? []) {
    const rateRuleId = randomUUID();
    await db.insert(schema.rateRules).values({
      id: rateRuleId,
      roomTypeId,
      label: rule.label,
      startDate: rule.startDate,
      endDate: rule.endDate,
    });
    await db.insert(schema.rateRuleRates).values(
      Object.entries(rule.rates).map(([guestCount, nightlyRateMinor]) => ({
        rateRuleId,
        guestCount: Number(guestCount),
        nightlyRateMinor,
      })),
    );
  }

  const offers: Array<{ id: string; name: string }> = [];
  for (const [index, offer] of (options.offers ?? []).entries()) {
    const offerId = randomUUID();
    const offerName = offer.name ?? `Test Offer ${suffix} ${index + 1}`;
    await db.insert(schema.offers).values({
      id: offerId,
      name: offerName,
      description: "Test fixture offer",
      discountPercent: offer.discountPercent,
      minNights: offer.minNights,
      validFrom: offer.validFrom,
      validTo: offer.validTo,
      active: offer.active ?? true,
    });
    if (offer.attachToRoomType ?? true) {
      await db.insert(schema.offerRoomTypes).values({ offerId, roomTypeId });
    }
    offers.push({ id: offerId, name: offerName });
  }

  let cleanedUp = false;
  const cleanup = async () => {
    if (cleanedUp) {
      return;
    }
    cleanedUp = true;

    const reservationRows = await db
      .select({ id: schema.reservations.id })
      .from(schema.reservations)
      .where(eq(schema.reservations.roomTypeId, roomTypeId));
    const reservationIds = reservationRows.map((row) => row.id);

    await db.delete(schema.roomOccupancy).where(inArray(schema.roomOccupancy.roomId, rooms.map((room) => room.id)));
    if (reservationIds.length > 0) {
      await db.delete(schema.roomOccupancy).where(inArray(schema.roomOccupancy.reservationId, reservationIds));
      await db.delete(schema.auditLogs).where(inArray(schema.auditLogs.reservationId, reservationIds));
      await db.delete(schema.reservations).where(inArray(schema.reservations.id, reservationIds));
    }

    const ruleRows = await db
      .select({ id: schema.rateRules.id })
      .from(schema.rateRules)
      .where(eq(schema.rateRules.roomTypeId, roomTypeId));
    if (ruleRows.length > 0) {
      await db.delete(schema.rateRuleRates).where(
        inArray(
          schema.rateRuleRates.rateRuleId,
          ruleRows.map((rule) => rule.id),
        ),
      );
      await db.delete(schema.rateRules).where(
        inArray(
          schema.rateRules.id,
          ruleRows.map((rule) => rule.id),
        ),
      );
    }

    if (offers.length > 0) {
      await db.delete(schema.offerRoomTypes).where(
        inArray(
          schema.offerRoomTypes.offerId,
          offers.map((offer) => offer.id),
        ),
      );
      await db.delete(schema.offers).where(
        inArray(
          schema.offers.id,
          offers.map((offer) => offer.id),
        ),
      );
    }

    await db.delete(schema.roomTypeBaseRates).where(eq(schema.roomTypeBaseRates.roomTypeId, roomTypeId));
    await db.delete(schema.rooms).where(eq(schema.rooms.roomTypeId, roomTypeId));
    await db.delete(schema.roomTypes).where(eq(schema.roomTypes.id, roomTypeId));
  };

  return {
    suffix,
    roomTypeId,
    roomTypeSlug,
    roomIds: rooms.map((room) => room.id),
    rooms,
    offers,
    cleanup,
  };
}

export async function getSeedStaff() {
  const [admin] = await db
    .select({ id: schema.user.id, role: schema.user.role })
    .from(schema.user)
    .where(eq(schema.user.email, "admin@maisonetoile.example"))
    .limit(1);
  const [receptionist] = await db
    .select({ id: schema.user.id, role: schema.user.role })
    .from(schema.user)
    .where(eq(schema.user.email, "reception@maisonetoile.example"))
    .limit(1);

  if (!admin || !receptionist) {
    throw new Error("Seed staff accounts are required for integration tests. Run `npm run db:migrate && npm run db:seed`.");
  }

  return { admin, receptionist };
}
