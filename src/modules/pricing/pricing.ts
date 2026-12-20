import { and, eq, inArray } from "drizzle-orm";
import type { DbExecutor } from "@/db/executor";
import {
  offerRoomTypes,
  offers,
  rateRuleRates,
  rateRules,
  roomTypeBaseRates,
  roomTypes,
} from "@/db/schema";
import type { BookingSettings } from "@/modules/settings/booking-policy";
import { assertStayRange, enumerateStayDates } from "@/modules/booking/dates";
import {
  GuestCapacityError,
  PricingMatrixError,
  RoomTypeNotFoundError,
} from "@/modules/booking/errors";
import {
  formatPercentHundredths,
  parsePercentToHundredths,
  percentOfMinor,
} from "./percent";

export type PricingRoomType = {
  id: string;
  slug: string;
  name: string;
  maxGuests: number;
  active: boolean;
};

export type PricingRateRule = {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
  rates: Record<number, number>;
};

export type PricingOffer = {
  id: string;
  name: string;
  /** Decimal percentage as stored, e.g. "10.00". */
  discountPercent: string;
  minNights: number;
  validFrom: string;
  validTo: string;
  active: boolean;
  roomTypeIds: string[];
};

export type PricingDataset = {
  roomType: PricingRoomType;
  baseRates: Record<number, number>;
  rateRules: PricingRateRule[];
  offers: PricingOffer[];
};

export type PricedNight = {
  stayDate: string;
  guestCount: number;
  baseRateMinor: number;
  discountMinor: number;
  netRateMinor: number;
  rateRuleId: string | null;
  rateLabel: string | null;
  offerId: string | null;
  offerName: string | null;
};

export type StayQuote = {
  roomTypeId: string;
  roomTypeSlug: string;
  roomTypeName: string;
  guestCount: number;
  checkInDate: string;
  checkOutDate: string;
  nights: PricedNight[];
  subtotalMinor: number;
  discountMinor: number;
  feesMinor: number;
  totalMinor: number;
  currency: "EGP";
  depositRatePercent: string;
  depositDueMinor: number;
  appliedOffer: {
    id: string;
    name: string;
    discountPercent: string;
  } | null;
};

export type PriceStayInput = {
  guestCount: number;
  checkInDate: string;
  checkOutDate: string;
  bookingSettings: BookingSettings;
};

function positiveInteger(value: number, label: string): number {
  if (!Number.isInteger(value) || value <= 0) {
    throw new PricingMatrixError(`${label} must be a positive integer in piastres.`);
  }
  return value;
}

function compareOffers(a: PricingOffer, b: PricingOffer): number {
  const aBp = parsePercentToHundredths(a.discountPercent);
  const bBp = parsePercentToHundredths(b.discountPercent);
  if (aBp !== bBp) {
    return bBp - aBp;
  }
  return a.id.localeCompare(b.id);
}

function isOfferEligible(
  offer: PricingOffer,
  input: { roomTypeId: string; checkInDate: string; nightCount: number },
): boolean {
  if (!offer.active) {
    return false;
  }
  if (!offer.roomTypeIds.includes(input.roomTypeId)) {
    return false;
  }
  if (input.nightCount < offer.minNights) {
    return false;
  }
  return input.checkInDate >= offer.validFrom && input.checkInDate <= offer.validTo;
}

/**
 * Pure pricing resolution: exact guest-count base matrix, date-range overrides
 * (half-open night range), and at most one eligible offer (highest percentage).
 * Offers never stack. All amounts remain integer piastres.
 */
export function priceStay(dataset: PricingDataset, input: PriceStayInput): StayQuote {
  const { roomType, baseRates, rateRules: rules, offers: offerList } = dataset;
  const { guestCount, checkInDate, checkOutDate, bookingSettings } = input;

  assertStayRange(checkInDate, checkOutDate);

  if (!Number.isInteger(guestCount) || guestCount < 1) {
    throw new GuestCapacityError("Guest count must be at least 1.");
  }
  if (guestCount > roomType.maxGuests) {
    throw new GuestCapacityError(
      `${roomType.name} accommodates at most ${roomType.maxGuests} guest(s).`,
    );
  }

  if (baseRates[guestCount] === undefined) {
    throw new PricingMatrixError(
      `Base rate matrix for ${roomType.name} is missing guest count ${guestCount}.`,
    );
  }
  const baseGuestRate = positiveInteger(
    baseRates[guestCount],
    `Base rate for ${roomType.name} at ${guestCount} guest(s)`,
  );

  const stayDates = enumerateStayDates(checkInDate, checkOutDate);
  const nightCount = stayDates.length;

  const eligibleOffers = offerList
    .filter((offer) =>
      isOfferEligible(offer, { roomTypeId: roomType.id, checkInDate, nightCount }),
    )
    .sort(compareOffers);
  const bestOffer = eligibleOffers[0] ?? null;

  let bestOfferBasisPoints = 0;
  if (bestOffer) {
    bestOfferBasisPoints = parsePercentToHundredths(bestOffer.discountPercent);
    if (bestOfferBasisPoints <= 0 || bestOfferBasisPoints > 10_000) {
      throw new PricingMatrixError(
        `Offer "${bestOffer.name}" has an invalid discount percentage.`,
      );
    }
  }

  let subtotalMinor = 0;
  let discountMinor = 0;
  const nights: PricedNight[] = [];

  for (const stayDate of stayDates) {
    const matchingRules = rules.filter(
      (rule) => stayDate >= rule.startDate && stayDate < rule.endDate,
    );
    if (matchingRules.length > 1) {
      throw new PricingMatrixError(
        `Overlapping rate rules apply to ${roomType.name} on ${stayDate}.`,
      );
    }

    const rule = matchingRules[0] ?? null;
    let baseRateMinor = baseGuestRate;
    if (rule) {
      if (rule.rates[guestCount] === undefined) {
        throw new PricingMatrixError(
          `Rate rule "${rule.label}" is missing guest count ${guestCount}.`,
        );
      }
      baseRateMinor = positiveInteger(
        rule.rates[guestCount],
        `Rate rule "${rule.label}" rate at ${guestCount} guest(s)`,
      );
    }

    const nightDiscountMinor = bestOffer
      ? percentOfMinor(baseRateMinor, bestOfferBasisPoints)
      : 0;
    const netRateMinor = baseRateMinor - nightDiscountMinor;

    subtotalMinor += baseRateMinor;
    discountMinor += nightDiscountMinor;

    nights.push({
      stayDate,
      guestCount,
      baseRateMinor,
      discountMinor: nightDiscountMinor,
      netRateMinor,
      rateRuleId: rule?.id ?? null,
      rateLabel: rule?.label ?? null,
      offerId: bestOffer?.id ?? null,
      offerName: bestOffer?.name ?? null,
    });
  }

  const feesMinor = bookingSettings.taxesAndFeesEnabled
    ? positiveIntegerOrZero(bookingSettings.feesMinor, "Fees")
    : 0;
  const totalMinor = subtotalMinor - discountMinor + feesMinor;

  if (totalMinor < 0) {
    throw new PricingMatrixError("Calculated total cannot be negative.");
  }

  const depositBasisPoints = parsePercentToHundredths(bookingSettings.depositRatePercent);
  if (depositBasisPoints <= 0 || depositBasisPoints > 10_000) {
    throw new PricingMatrixError("Deposit percentage must be greater than 0 and at most 100.");
  }
  const depositRatePercent = formatPercentHundredths(depositBasisPoints);
  const depositDueMinor = percentOfMinor(totalMinor, depositBasisPoints);

  return {
    roomTypeId: roomType.id,
    roomTypeSlug: roomType.slug,
    roomTypeName: roomType.name,
    guestCount,
    checkInDate,
    checkOutDate,
    nights,
    subtotalMinor,
    discountMinor,
    feesMinor,
    totalMinor,
    currency: bookingSettings.currency,
    depositRatePercent,
    depositDueMinor,
    appliedOffer: bestOffer
      ? {
          id: bestOffer.id,
          name: bestOffer.name,
          discountPercent: bestOffer.discountPercent,
        }
      : null,
  };
}

function positiveIntegerOrZero(value: number, label: string): number {
  if (!Number.isInteger(value) || value < 0) {
    throw new PricingMatrixError(`${label} must be a non-negative integer in piastres.`);
  }
  return value;
}

export async function loadPricingDataset(
  executor: DbExecutor,
  roomTypeId: string,
): Promise<PricingDataset> {
  const [roomType] = await executor
    .select({
      id: roomTypes.id,
      slug: roomTypes.slug,
      name: roomTypes.name,
      maxGuests: roomTypes.maxGuests,
      active: roomTypes.active,
    })
    .from(roomTypes)
    .where(eq(roomTypes.id, roomTypeId))
    .limit(1);

  if (!roomType) {
    throw new RoomTypeNotFoundError();
  }

  const baseRateRows = await executor
    .select({
      guestCount: roomTypeBaseRates.guestCount,
      nightlyRateMinor: roomTypeBaseRates.nightlyRateMinor,
    })
    .from(roomTypeBaseRates)
    .where(eq(roomTypeBaseRates.roomTypeId, roomTypeId));

  const baseRates: Record<number, number> = {};
  for (const row of baseRateRows) {
    baseRates[row.guestCount] = row.nightlyRateMinor;
  }

  const ruleRows = await executor
    .select({
      id: rateRules.id,
      label: rateRules.label,
      startDate: rateRules.startDate,
      endDate: rateRules.endDate,
    })
    .from(rateRules)
    .where(eq(rateRules.roomTypeId, roomTypeId));

  const rateRulesForType: PricingRateRule[] = [];
  if (ruleRows.length > 0) {
    const rateRows = await executor
      .select({
        rateRuleId: rateRuleRates.rateRuleId,
        guestCount: rateRuleRates.guestCount,
        nightlyRateMinor: rateRuleRates.nightlyRateMinor,
      })
      .from(rateRuleRates)
      .where(
        inArray(
          rateRuleRates.rateRuleId,
          ruleRows.map((rule) => rule.id),
        ),
      );

    const ratesByRule = new Map<string, Record<number, number>>();
    for (const row of rateRows) {
      const target = ratesByRule.get(row.rateRuleId) ?? {};
      target[row.guestCount] = row.nightlyRateMinor;
      ratesByRule.set(row.rateRuleId, target);
    }

    for (const rule of ruleRows) {
      rateRulesForType.push({
        ...rule,
        rates: ratesByRule.get(rule.id) ?? {},
      });
    }
  }

  const offerRows = await executor
    .select({
      id: offers.id,
      name: offers.name,
      discountPercent: offers.discountPercent,
      minNights: offers.minNights,
      validFrom: offers.validFrom,
      validTo: offers.validTo,
      active: offers.active,
    })
    .from(offers)
    .innerJoin(offerRoomTypes, eq(offerRoomTypes.offerId, offers.id))
    .where(and(eq(offerRoomTypes.roomTypeId, roomTypeId), eq(offers.active, true)));

  return {
    roomType,
    baseRates,
    rateRules: rateRulesForType,
    offers: offerRows.map((offer) => ({
      ...offer,
      roomTypeIds: [roomTypeId],
    })),
  };
}

export async function quoteStay(
  executor: DbExecutor,
  input: {
    roomTypeId: string;
    guestCount: number;
    checkInDate: string;
    checkOutDate: string;
    bookingSettings: BookingSettings;
  },
): Promise<StayQuote> {
  const dataset = await loadPricingDataset(executor, input.roomTypeId);
  return priceStay(dataset, input);
}
