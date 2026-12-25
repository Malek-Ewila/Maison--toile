import { randomUUID } from "node:crypto";
import { eq, inArray, or } from "drizzle-orm";
import { verifyActiveTestDatabaseConnection } from "../../scripts/test-db/config";
import { db, pool } from "@/db";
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
  trackEntityId: (entityId: string) => void;
  addCleanup: (hook: () => Promise<void>) => void;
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
  await verifyActiveTestDatabaseConnection(pool);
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
  const cleanupHooks: Array<() => Promise<void>> = [];
  const trackedEntityIds = new Set<string>();
  const cleanup = async () => {
    await verifyActiveTestDatabaseConnection(pool);
    if (cleanedUp) {
      return;
    }
    cleanedUp = true;

    for (const hook of cleanupHooks.splice(0).reverse()) {
      try {
        await hook();
      } catch (error) {
        console.error("Fixture cleanup hook failed", error);
      }
    }

    const roomRows = await db
      .select({ id: schema.rooms.id })
      .from(schema.rooms)
      .where(eq(schema.rooms.roomTypeId, roomTypeId));
    const roomIds = Array.from(
      new Set([...rooms.map((room) => room.id), ...roomRows.map((room) => room.id)]),
    );
    const reservationRows = await db
      .select({ id: schema.reservations.id })
      .from(schema.reservations)
      .where(
        or(
          eq(schema.reservations.roomTypeId, roomTypeId),
          inArray(schema.reservations.roomId, roomIds),
        ),
      );
    const reservationIds = reservationRows.map((row) => row.id);

    const ruleRows = await db
      .select({ id: schema.rateRules.id })
      .from(schema.rateRules)
      .where(eq(schema.rateRules.roomTypeId, roomTypeId));
    const ruleIds = ruleRows.map((rule) => rule.id);

    const blockRows = await db
      .select({ id: schema.roomBlocks.id })
      .from(schema.roomBlocks)
      .where(inArray(schema.roomBlocks.roomId, roomIds));
    const blockIds = blockRows.map((block) => block.id);

    const linkedOfferRows = await db
      .select({ offerId: schema.offerRoomTypes.offerId })
      .from(schema.offerRoomTypes)
      .where(eq(schema.offerRoomTypes.roomTypeId, roomTypeId));
    const offerIds = Array.from(
      new Set([...offers.map((offer) => offer.id), ...linkedOfferRows.map((row) => row.offerId)]),
    );

    const auditEntityIds = [
      roomTypeId,
      ...roomIds,
      ...ruleIds,
      ...blockIds,
      ...offerIds,
      ...trackedEntityIds,
    ];

    await db.delete(schema.roomOccupancy).where(inArray(schema.roomOccupancy.roomId, roomIds));
    if (reservationIds.length > 0) {
      await db
        .delete(schema.roomOccupancy)
        .where(inArray(schema.roomOccupancy.reservationId, reservationIds));
      await db
        .delete(schema.auditLogs)
        .where(
          or(
            inArray(schema.auditLogs.reservationId, reservationIds),
            inArray(schema.auditLogs.entityId, auditEntityIds),
          ),
        );
      await db.delete(schema.reservations).where(inArray(schema.reservations.id, reservationIds));
    } else {
      await db
        .delete(schema.auditLogs)
        .where(inArray(schema.auditLogs.entityId, auditEntityIds));
    }

    if (blockIds.length > 0) {
      await db.delete(schema.roomBlocks).where(inArray(schema.roomBlocks.id, blockIds));
    }

    if (ruleIds.length > 0) {
      await db.delete(schema.rateRuleRates).where(inArray(schema.rateRuleRates.rateRuleId, ruleIds));
      await db.delete(schema.rateRules).where(inArray(schema.rateRules.id, ruleIds));
    }

    if (offerIds.length > 0) {
      await db
        .delete(schema.offerRoomTypes)
        .where(inArray(schema.offerRoomTypes.offerId, offerIds));
      await db.delete(schema.offers).where(inArray(schema.offers.id, offerIds));
    }

    await db.delete(schema.roomTypeBaseRates).where(eq(schema.roomTypeBaseRates.roomTypeId, roomTypeId));
    await db.delete(schema.rooms).where(inArray(schema.rooms.id, roomIds));
    await db.delete(schema.roomTypes).where(eq(schema.roomTypes.id, roomTypeId));
  };

  return {
    suffix,
    roomTypeId,
    roomTypeSlug,
    roomIds: rooms.map((room) => room.id),
    rooms,
    offers,
    trackEntityId: (entityId) => {
      trackedEntityIds.add(entityId);
    },
    addCleanup: (hook) => {
      cleanupHooks.push(hook);
    },
    cleanup,
  };
}

export async function getSeedStaff() {
  await verifyActiveTestDatabaseConnection(pool);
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
