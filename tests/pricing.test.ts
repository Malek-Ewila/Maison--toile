import { describe, expect, it } from "vitest";
import type { BookingSettings } from "@/modules/settings/booking-policy";
import {
  formatPercentHundredths,
  parsePercentToHundredths,
  percentOfMinor,
} from "@/modules/pricing/percent";
import { priceStay, type PricingDataset } from "@/modules/pricing/pricing";
import {
  addDaysToStayDate,
  enumerateStayDates,
  hotelDateString,
  isValidStayDate,
} from "@/modules/booking/dates";
import { GuestCapacityError, PricingMatrixError } from "@/modules/booking/errors";

const baseSettings: BookingSettings = {
  currency: "EGP",
  depositRatePercent: 25,
  holdMinutes: 15,
  autoConfirmOnline: true,
  taxesAndFeesEnabled: false,
  feesMinor: 0,
  hotelTimezone: "Africa/Cairo",
};

function makeDataset(overrides: Partial<PricingDataset> = {}): PricingDataset {
  return {
    roomType: {
      id: "rt-1",
      slug: "room-type-1",
      name: "Test Suite",
      maxGuests: 3,
      active: true,
    },
    baseRates: { 1: 100_000, 2: 150_000, 3: 190_000 },
    rateRules: [],
    offers: [],
    ...overrides,
  };
}

describe("percentage and deposit arithmetic", () => {
  it("parses and formats percentages in exact hundredths", () => {
    expect(parsePercentToHundredths("10.00")).toBe(1000);
    expect(parsePercentToHundredths("12.5")).toBe(1250);
    expect(parsePercentToHundredths(25)).toBe(2500);
    expect(formatPercentHundredths(2500)).toBe("25.00");
  });

  it("rounds percentages half-up to whole piastres and never exceeds base", () => {
    expect(percentOfMinor(2, 2500)).toBe(1);
    expect(percentOfMinor(1, 2500)).toBe(0);
    expect(percentOfMinor(10_000, 1000)).toBe(1000);
    expect(percentOfMinor(10_000, 10_000)).toBe(10_000);
  });
});

describe("stay date helpers", () => {
  it("enumerates nights with check-out excluded and handles month boundaries", () => {
    expect(enumerateStayDates("2099-05-10", "2099-05-13")).toEqual([
      "2099-05-10",
      "2099-05-11",
      "2099-05-12",
    ]);
    expect(addDaysToStayDate("2099-02-27", 3)).toBe("2099-03-02");
  });

  it("rejects malformed and impossible calendar dates", () => {
    expect(isValidStayDate("2099-02-30")).toBe(false);
    expect(isValidStayDate("2099-13-01")).toBe(false);
    expect(isValidStayDate("not-a-date")).toBe(false);
    expect(() => enumerateStayDates("2099-05-10", "2099-05-10")).toThrow(/after check-in/);
  });

  it("computes the hotel-local date in Africa/Cairo", () => {
    expect(hotelDateString(new Date("2026-12-20T22:30:00.000Z"), "Africa/Cairo")).toBe("2026-12-21");
    expect(hotelDateString(new Date("2026-12-20T21:59:59.000Z"), "Africa/Cairo")).toBe("2026-12-20");
  });
});

describe("guest-tier stay pricing", () => {
  it("prices every night from the exact guest-count base matrix and takes a 25% deposit", () => {
    const quote = priceStay(makeDataset(), {
      guestCount: 2,
      checkInDate: "2099-05-10",
      checkOutDate: "2099-05-13",
      bookingSettings: baseSettings,
    });

    expect(quote.nights).toHaveLength(3);
    expect(quote.nights.every((night) => night.guestCount === 2)).toBe(true);
    expect(quote.nights.map((night) => night.baseRateMinor)).toEqual([150_000, 150_000, 150_000]);
    expect(quote.subtotalMinor).toBe(450_000);
    expect(quote.discountMinor).toBe(0);
    expect(quote.feesMinor).toBe(0);
    expect(quote.totalMinor).toBe(450_000);
    expect(quote.depositRatePercent).toBe("25.00");
    expect(quote.depositDueMinor).toBe(112_500);
    expect(quote.currency).toBe("EGP");
    expect(quote.appliedOffer).toBeNull();
  });

  it("rejects guest counts above capacity and missing matrix rows", () => {
    expect(() =>
      priceStay(makeDataset(), {
        guestCount: 4,
        checkInDate: "2099-05-10",
        checkOutDate: "2099-05-11",
        bookingSettings: baseSettings,
      }),
    ).toThrow(GuestCapacityError);

    expect(() =>
      priceStay(makeDataset({ baseRates: { 1: 100_000, 2: 150_000 } }), {
        guestCount: 3,
        checkInDate: "2099-05-10",
        checkOutDate: "2099-05-11",
        bookingSettings: baseSettings,
      }),
    ).toThrow(PricingMatrixError);
  });

  it("applies date-range overrides on [start, end) with base rates outside the range", () => {
    const dataset = makeDataset({
      rateRules: [
        {
          id: "rule-1",
          label: "May Peak",
          startDate: "2099-05-11",
          endDate: "2099-05-13",
          rates: { 1: 120_000, 2: 200_000, 3: 250_000 },
        },
      ],
    });

    const quote = priceStay(dataset, {
      guestCount: 2,
      checkInDate: "2099-05-10",
      checkOutDate: "2099-05-14",
      bookingSettings: baseSettings,
    });

    expect(quote.nights.map((night) => night.baseRateMinor)).toEqual([
      150_000,
      200_000,
      200_000,
      150_000,
    ]);
    expect(quote.nights.map((night) => night.rateRuleId)).toEqual([
      null,
      "rule-1",
      "rule-1",
      null,
    ]);
    expect(quote.nights.map((night) => night.rateLabel)).toEqual([
      null,
      "May Peak",
      "May Peak",
      null,
    ]);
    expect(quote.subtotalMinor).toBe(700_000);
  });

  it("allows adjacent overrides and fails loudly if overlapping rules are supplied", () => {
    const adjacent = makeDataset({
      rateRules: [
        { id: "r1", label: "A", startDate: "2099-05-10", endDate: "2099-05-12", rates: { 1: 1, 2: 110_000, 3: 120_000 } },
        { id: "r2", label: "B", startDate: "2099-05-12", endDate: "2099-05-14", rates: { 1: 1, 2: 130_000, 3: 140_000 } },
      ],
    });
    const quote = priceStay(adjacent, {
      guestCount: 2,
      checkInDate: "2099-05-11",
      checkOutDate: "2099-05-13",
      bookingSettings: baseSettings,
    });
    expect(quote.nights.map((night) => night.baseRateMinor)).toEqual([110_000, 130_000]);

    const overlapping = makeDataset({
      rateRules: [
        { id: "r1", label: "A", startDate: "2099-05-10", endDate: "2099-05-13", rates: { 1: 1, 2: 110_000, 3: 120_000 } },
        { id: "r2", label: "B", startDate: "2099-05-12", endDate: "2099-05-14", rates: { 1: 1, 2: 130_000, 3: 140_000 } },
      ],
    });
    expect(() =>
      priceStay(overlapping, {
        guestCount: 2,
        checkInDate: "2099-05-11",
        checkOutDate: "2099-05-13",
        bookingSettings: baseSettings,
      }),
    ).toThrow(PricingMatrixError);
  });

  it("fails loudly when an override matrix lacks the exact guest count", () => {
    const dataset = makeDataset({
      rateRules: [
        { id: "r1", label: "Incomplete", startDate: "2099-05-10", endDate: "2099-05-12", rates: { 1: 120_000 } },
      ],
    });
    expect(() =>
      priceStay(dataset, {
        guestCount: 2,
        checkInDate: "2099-05-10",
        checkOutDate: "2099-05-11",
        bookingSettings: baseSettings,
      }),
    ).toThrow(PricingMatrixError);
  });
});

describe("offer eligibility and single-offer selection", () => {
  const offers = [
    {
      id: "offer-10",
      name: "Ten",
      discountPercent: "10.00",
      minNights: 3,
      validFrom: "2099-05-01",
      validTo: "2099-05-31",
      active: true,
      roomTypeIds: ["rt-1"],
    },
    {
      id: "offer-15",
      name: "Fifteen",
      discountPercent: "15.00",
      minNights: 3,
      validFrom: "2099-05-01",
      validTo: "2099-05-31",
      active: true,
      roomTypeIds: ["rt-1"],
    },
    {
      id: "offer-wrong-type",
      name: "Other Type",
      discountPercent: "30.00",
      minNights: 1,
      validFrom: "2099-05-01",
      validTo: "2099-05-31",
      active: true,
      roomTypeIds: ["rt-other"],
    },
    {
      id: "offer-inactive",
      name: "Inactive",
      discountPercent: "40.00",
      minNights: 1,
      validFrom: "2099-05-01",
      validTo: "2099-05-31",
      active: false,
      roomTypeIds: ["rt-1"],
    },
  ];

  it("applies only the single best eligible offer and never stacks", () => {
    const dataset = makeDataset({
      offers,
      rateRules: [
        { id: "rule-1", label: "Peak", startDate: "2099-05-11", endDate: "2099-05-12", rates: { 1: 100_000, 2: 200_000, 3: 220_000 } },
      ],
    });

    const quote = priceStay(dataset, {
      guestCount: 2,
      checkInDate: "2099-05-10",
      checkOutDate: "2099-05-13",
      bookingSettings: baseSettings,
    });

    expect(quote.appliedOffer).toEqual({
      id: "offer-15",
      name: "Fifteen",
      discountPercent: "15.00",
    });
    // 15% of 150000 = 22500; 15% of 200000 = 30000; 15% of 150000 = 22500.
    expect(quote.nights.map((night) => night.discountMinor)).toEqual([22_500, 30_000, 22_500]);
    expect(quote.nights.map((night) => night.netRateMinor)).toEqual([127_500, 170_000, 127_500]);
    expect(quote.discountMinor).toBe(75_000);
    expect(quote.subtotalMinor).toBe(500_000);
    expect(quote.totalMinor).toBe(425_000);
    expect(quote.depositDueMinor).toBe(106_250);
    expect(quote.nights.every((night) => night.offerId === "offer-15")).toBe(true);
  });

  it("requires the minimum night count", () => {
    const quote = priceStay(makeDataset({ offers }), {
      guestCount: 1,
      checkInDate: "2099-05-10",
      checkOutDate: "2099-05-12",
      bookingSettings: baseSettings,
    });
    expect(quote.appliedOffer).toBeNull();
    expect(quote.discountMinor).toBe(0);
    expect(quote.totalMinor).toBe(200_000);
  });

  it("uses the stay check-in date against validFrom/validTo inclusively", () => {
    const windowOffers = [
      {
        ...offers[1],
        id: "window",
        name: "Window",
        minNights: 1,
        validFrom: "2099-05-10",
        validTo: "2099-05-12",
      },
    ];

    const insideStart = priceStay(makeDataset({ offers: windowOffers }), {
      guestCount: 1,
      checkInDate: "2099-05-10",
      checkOutDate: "2099-05-11",
      bookingSettings: baseSettings,
    });
    expect(insideStart.appliedOffer?.id).toBe("window");

    const insideEnd = priceStay(makeDataset({ offers: windowOffers }), {
      guestCount: 1,
      checkInDate: "2099-05-12",
      checkOutDate: "2099-05-13",
      bookingSettings: baseSettings,
    });
    expect(insideEnd.appliedOffer?.id).toBe("window");

    const afterEnd = priceStay(makeDataset({ offers: windowOffers }), {
      guestCount: 1,
      checkInDate: "2099-05-13",
      checkOutDate: "2099-05-14",
      bookingSettings: baseSettings,
    });
    expect(afterEnd.appliedOffer).toBeNull();
  });

  it("ignores inactive offers and offers not linked to the room type", () => {
    const onlyIneligible = offers.filter(
      (offer) => offer.id === "offer-wrong-type" || offer.id === "offer-inactive",
    );
    const quote = priceStay(makeDataset({ offers: onlyIneligible }), {
      guestCount: 1,
      checkInDate: "2099-05-10",
      checkOutDate: "2099-05-11",
      bookingSettings: baseSettings,
    });
    expect(quote.appliedOffer).toBeNull();
    expect(quote.discountMinor).toBe(0);
  });
});

describe("fees and deposit snapshot", () => {
  it("adds fees only when taxesAndFeesEnabled is true and snapshots the deposit rate", () => {
    const enabled = priceStay(makeDataset(), {
      guestCount: 2,
      checkInDate: "2099-05-10",
      checkOutDate: "2099-05-11",
      bookingSettings: {
        ...baseSettings,
        depositRatePercent: 30,
        taxesAndFeesEnabled: true,
        feesMinor: 10_000,
      },
    });
    expect(enabled.subtotalMinor).toBe(150_000);
    expect(enabled.feesMinor).toBe(10_000);
    expect(enabled.totalMinor).toBe(160_000);
    expect(enabled.depositRatePercent).toBe("30.00");
    expect(enabled.depositDueMinor).toBe(48_000);

    const disabled = priceStay(makeDataset(), {
      guestCount: 2,
      checkInDate: "2099-05-10",
      checkOutDate: "2099-05-11",
      bookingSettings: {
        ...baseSettings,
        taxesAndFeesEnabled: false,
        feesMinor: 10_000,
      },
    });
    expect(disabled.feesMinor).toBe(0);
    expect(disabled.totalMinor).toBe(150_000);
  });
});
