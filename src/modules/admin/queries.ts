import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  offerRoomTypes,
  offers,
  rateRuleRates,
  rateRules,
  roomBlocks,
  rooms,
  roomTypeBaseRates,
  roomTypes,
  user,
} from "@/db/schema";

export type AdminRoom = {
  id: string;
  roomTypeId: string;
  roomTypeName: string;
  label: string;
  active: boolean;
  notes: string | null;
};

export type AdminRateRule = {
  id: string;
  roomTypeId: string;
  roomTypeName: string;
  label: string;
  startDate: string;
  endDate: string;
  rates: Record<number, number>;
};

export type AdminOffer = {
  id: string;
  name: string;
  description: string | null;
  discountPercent: string;
  minNights: number;
  validFrom: string;
  validTo: string;
  active: boolean;
  roomTypeIds: string[];
  roomTypeNames: string[];
  createdAt: Date;
  updatedAt: Date;
};

export type AdminRoomType = {
  id: string;
  name: string;
  slug: string;
  description: string;
  maxGuests: number;
  amenities: string[];
  active: boolean;
  sortOrder: number;
  baseRates: Record<number, number>;
  rooms: AdminRoom[];
  rateRules: AdminRateRule[];
};

export type AdminInventory = {
  roomTypes: AdminRoomType[];
  rooms: AdminRoom[];
  rateRules: AdminRateRule[];
  offers: AdminOffer[];
};

export type AdminRoomBlock = {
  id: string;
  roomId: string;
  roomLabel: string;
  roomTypeName: string;
  startDate: string;
  endDate: string;
  reason: string;
  createdAt: Date;
  createdByName: string | null;
};

/** Single read model for the rooms, rates and offers administration screens. */
export async function loadAdminInventory(): Promise<AdminInventory> {
  const [
    typeRows,
    baseRows,
    roomRows,
    ruleRows,
    ruleRateRows,
    offerRows,
    linkRows,
  ] = await Promise.all([
    db
      .select()
      .from(roomTypes)
      .orderBy(asc(roomTypes.sortOrder), asc(roomTypes.name)),
    db
      .select({
        roomTypeId: roomTypeBaseRates.roomTypeId,
        guestCount: roomTypeBaseRates.guestCount,
        nightlyRateMinor: roomTypeBaseRates.nightlyRateMinor,
      })
      .from(roomTypeBaseRates)
      .orderBy(asc(roomTypeBaseRates.guestCount)),
    db
      .select({
        id: rooms.id,
        roomTypeId: rooms.roomTypeId,
        roomTypeName: roomTypes.name,
        label: rooms.label,
        active: rooms.active,
        notes: rooms.notes,
      })
      .from(rooms)
      .innerJoin(roomTypes, eq(roomTypes.id, rooms.roomTypeId))
      .orderBy(asc(roomTypes.sortOrder), asc(rooms.label)),
    db
      .select({
        id: rateRules.id,
        roomTypeId: rateRules.roomTypeId,
        roomTypeName: roomTypes.name,
        label: rateRules.label,
        startDate: rateRules.startDate,
        endDate: rateRules.endDate,
      })
      .from(rateRules)
      .innerJoin(roomTypes, eq(roomTypes.id, rateRules.roomTypeId))
      .orderBy(asc(rateRules.startDate), asc(roomTypes.name)),
    db
      .select({
        rateRuleId: rateRuleRates.rateRuleId,
        guestCount: rateRuleRates.guestCount,
        nightlyRateMinor: rateRuleRates.nightlyRateMinor,
      })
      .from(rateRuleRates),
    db
      .select()
      .from(offers)
      .orderBy(desc(offers.active), asc(offers.validFrom), asc(offers.name)),
    db
      .select({
        offerId: offerRoomTypes.offerId,
        roomTypeId: offerRoomTypes.roomTypeId,
        roomTypeName: roomTypes.name,
      })
      .from(offerRoomTypes)
      .innerJoin(roomTypes, eq(roomTypes.id, offerRoomTypes.roomTypeId)),
  ]);

  const ratesByType = new Map<string, Record<number, number>>();
  for (const row of baseRows) {
    const target = ratesByType.get(row.roomTypeId) ?? {};
    target[row.guestCount] = row.nightlyRateMinor;
    ratesByType.set(row.roomTypeId, target);
  }

  const ratesByRule = new Map<string, Record<number, number>>();
  for (const row of ruleRateRows) {
    const target = ratesByRule.get(row.rateRuleId) ?? {};
    target[row.guestCount] = row.nightlyRateMinor;
    ratesByRule.set(row.rateRuleId, target);
  }

  const rateRulesForAdmin: AdminRateRule[] = ruleRows.map((rule) => ({
    ...rule,
    rates: ratesByRule.get(rule.id) ?? {},
  }));

  const linksByOffer = new Map<string, Array<{ roomTypeId: string; roomTypeName: string }>>();
  for (const link of linkRows) {
    const target = linksByOffer.get(link.offerId) ?? [];
    target.push({ roomTypeId: link.roomTypeId, roomTypeName: link.roomTypeName });
    linksByOffer.set(link.offerId, target);
  }

  const offersForAdmin: AdminOffer[] = offerRows.map((offer) => {
    const links = linksByOffer.get(offer.id) ?? [];
    return {
      id: offer.id,
      name: offer.name,
      description: offer.description,
      discountPercent: offer.discountPercent,
      minNights: offer.minNights,
      validFrom: offer.validFrom,
      validTo: offer.validTo,
      active: offer.active,
      roomTypeIds: links.map((link) => link.roomTypeId),
      roomTypeNames: links.map((link) => link.roomTypeName),
      createdAt: offer.createdAt,
      updatedAt: offer.updatedAt,
    };
  });

  const roomTypesForAdmin: AdminRoomType[] = typeRows.map((type) => ({
    id: type.id,
    name: type.name,
    slug: type.slug,
    description: type.description,
    maxGuests: type.maxGuests,
    amenities: type.amenities ?? [],
    active: type.active,
    sortOrder: type.sortOrder,
    baseRates: ratesByType.get(type.id) ?? {},
    rooms: roomRows.filter((room) => room.roomTypeId === type.id),
    rateRules: rateRulesForAdmin.filter((rule) => rule.roomTypeId === type.id),
  }));

  return {
    roomTypes: roomTypesForAdmin,
    rooms: roomRows,
    rateRules: rateRulesForAdmin,
    offers: offersForAdmin,
  };
}

export async function loadAdminRoomBlocks(): Promise<AdminRoomBlock[]> {
  const rows = await db
    .select({
      id: roomBlocks.id,
      roomId: roomBlocks.roomId,
      roomLabel: rooms.label,
      roomTypeName: roomTypes.name,
      startDate: roomBlocks.startDate,
      endDate: roomBlocks.endDate,
      reason: roomBlocks.reason,
      createdAt: roomBlocks.createdAt,
      createdByName: user.name,
    })
    .from(roomBlocks)
    .innerJoin(rooms, eq(rooms.id, roomBlocks.roomId))
    .innerJoin(roomTypes, eq(roomTypes.id, rooms.roomTypeId))
    .leftJoin(user, eq(user.id, roomBlocks.createdByUserId))
    .orderBy(desc(roomBlocks.startDate), asc(rooms.label))
    .limit(150);

  return rows;
}
