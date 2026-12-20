import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "@/db";
import { rateRules } from "@/db/schema";
import { searchAvailability } from "@/modules/booking/availability";
import { BookingValidationError, RateRuleOverlapError } from "@/modules/booking/errors";
import { createBookingHold } from "@/modules/booking/holds";
import { quoteStay } from "@/modules/pricing/pricing";
import { createRateRule } from "@/modules/pricing/rate-rules";
import { getBookingSettings } from "@/modules/settings/service";
import {
  BASE_NOW,
  createBookingFixture,
  FUTURE_STAY,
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

describe("database-backed pricing resolution", () => {
  it("loads the rate matrix, overrides, best offer and settings from MySQL", async () => {
    const fixture = await useFixture({
      maxGuests: 2,
      baseRates: { 1: 100_000, 2: 150_000 },
      rules: [
        {
          label: "May Peak",
          startDate: "2099-05-11",
          endDate: "2099-05-13",
          rates: { 1: 120_000, 2: 200_000 },
        },
      ],
      offers: [
        {
          name: "Test 10% Three Nights",
          discountPercent: "10.00",
          minNights: 3,
          validFrom: "2099-05-01",
          validTo: "2099-05-31",
        },
      ],
    });

    const settings = await getBookingSettings(db);
    expect(settings.depositRatePercent).toBe(25);
    expect(settings.holdMinutes).toBe(15);

    const quote = await quoteStay(db, {
      roomTypeId: fixture.roomTypeId,
      guestCount: 2,
      checkInDate: FUTURE_STAY.checkInDate,
      checkOutDate: FUTURE_STAY.checkOutDate,
      bookingSettings: settings,
    });

    expect(quote.roomTypeId).toBe(fixture.roomTypeId);
    expect(quote.nights.map((night) => night.baseRateMinor)).toEqual([150_000, 200_000, 200_000]);
    expect(quote.nights.map((night) => night.rateLabel)).toEqual([
      null,
      "May Peak",
      "May Peak",
    ]);
    expect(quote.subtotalMinor).toBe(550_000);
    expect(quote.discountMinor).toBe(55_000);
    expect(quote.totalMinor).toBe(495_000);
    expect(quote.depositDueMinor).toBe(123_750);
    expect(quote.depositRatePercent).toBe("25.00");
    expect(quote.appliedOffer?.id).toBe(fixture.offers[0].id);
    expect(quote.nights.every((night) => night.offerId === fixture.offers[0].id)).toBe(true);
  });

  it("persists and enforces non-overlapping rate rules per room type", async () => {
    const fixture = await useFixture({
      maxGuests: 2,
      baseRates: { 1: 100_000, 2: 160_000 },
    });

    const first = await createRateRule({
      roomTypeId: fixture.roomTypeId,
      label: "June First",
      startDate: "2099-06-01",
      endDate: "2099-06-05",
      rates: { 1: 110_000, 2: 170_000 },
    });

    await expect(
      createRateRule({
        roomTypeId: fixture.roomTypeId,
        label: "June Overlap",
        startDate: "2099-06-04",
        endDate: "2099-06-08",
        rates: { 1: 115_000, 2: 175_000 },
      }),
    ).rejects.toBeInstanceOf(RateRuleOverlapError);

    const adjacent = await createRateRule({
      roomTypeId: fixture.roomTypeId,
      label: "June Adjacent",
      startDate: "2099-06-05",
      endDate: "2099-06-10",
      rates: { 1: 120_000, 2: 180_000 },
    });

    expect(adjacent.startDate).toBe("2099-06-05");
    const rules = await db
      .select()
      .from(rateRules)
      .where(eq(rateRules.roomTypeId, fixture.roomTypeId));
    expect(rules.map((rule) => rule.id).sort()).toEqual([first.id, adjacent.id].sort());

    await expect(
      createRateRule({
        roomTypeId: fixture.roomTypeId,
        label: "Incomplete",
        startDate: "2099-07-01",
        endDate: "2099-07-03",
        rates: { 1: 110_000 },
      }),
    ).rejects.toBeInstanceOf(BookingValidationError);

    const settings = await getBookingSettings(db);
    const quote = await quoteStay(db, {
      roomTypeId: fixture.roomTypeId,
      guestCount: 2,
      checkInDate: "2099-06-04",
      checkOutDate: "2099-06-06",
      bookingSettings: settings,
    });
    expect(quote.nights.map((night) => night.baseRateMinor)).toEqual([170_000, 180_000]);
    expect(quote.nights.map((night) => night.rateLabel)).toEqual([
      "June First",
      "June Adjacent",
    ]);
  });

  it("serialises concurrent overlapping rate-rule creation so only one succeeds", async () => {
    const fixture = await useFixture({
      maxGuests: 1,
      baseRates: { 1: 100_000 },
    });

    const settled = await Promise.allSettled([
      createRateRule({
        roomTypeId: fixture.roomTypeId,
        label: "Concurrent A",
        startDate: "2099-07-01",
        endDate: "2099-07-05",
        rates: { 1: 110_000 },
      }),
      createRateRule({
        roomTypeId: fixture.roomTypeId,
        label: "Concurrent B",
        startDate: "2099-07-03",
        endDate: "2099-07-07",
        rates: { 1: 112_000 },
      }),
    ]);

    const fulfilled = settled.filter((result) => result.status === "fulfilled");
    const rejected = settled.filter((result) => result.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].status === "rejected" && rejected[0].reason).toBeInstanceOf(
      RateRuleOverlapError,
    );
  });
});

describe("availability search", () => {
  it("reports available rooms and blocks them while a hold is active", async () => {
    const fixture = await useFixture({
      maxGuests: 1,
      baseRates: { 1: 100_000 },
    });

    const before = await searchAvailability(
      {
        checkInDate: FUTURE_STAY.checkInDate,
        checkOutDate: FUTURE_STAY.checkOutDate,
        guestCount: 1,
      },
      { now: BASE_NOW },
    );
    const beforeType = before.roomTypes.find((type) => type.roomType.id === fixture.roomTypeId);
    expect(beforeType?.availableRoomCount).toBe(1);
    expect(beforeType?.quote.totalMinor).toBe(300_000);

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

    const during = await searchAvailability(
      {
        checkInDate: FUTURE_STAY.checkInDate,
        checkOutDate: FUTURE_STAY.checkOutDate,
        guestCount: 1,
      },
      { now: new Date(BASE_NOW.getTime() + 60_000) },
    );
    const duringType = during.roomTypes.find((type) => type.roomType.id === fixture.roomTypeId);
    expect(duringType?.availableRoomCount).toBe(0);

    const afterExpiry = await searchAvailability(
      {
        checkInDate: FUTURE_STAY.checkInDate,
        checkOutDate: FUTURE_STAY.checkOutDate,
        guestCount: 1,
      },
      { now: hold.holdExpiresAt },
    );
    const afterType = afterExpiry.roomTypes.find((type) => type.roomType.id === fixture.roomTypeId);
    expect(afterType?.availableRoomCount).toBe(1);
  });
});
