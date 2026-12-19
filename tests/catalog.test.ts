import { describe, expect, it } from "vitest";
import {
  demoOffers,
  demoRateRules,
  lowestNightlyRateMinor,
  roomTypeSeeds,
  totalRoomCount,
} from "@/content/catalog";

describe("demo catalogue", () => {
  it("describes exactly 18 rooms across five room types", () => {
    expect(roomTypeSeeds).toHaveLength(5);
    expect(totalRoomCount).toBe(18);
  });

  it("uses unique slugs and globally unique room labels", () => {
    const slugs = roomTypeSeeds.map((roomType) => roomType.slug);
    const labels = roomTypeSeeds.flatMap((roomType) => roomType.roomLabels);

    expect(new Set(slugs).size).toBe(slugs.length);
    expect(new Set(labels).size).toBe(labels.length);
    expect(labels).toHaveLength(18);
  });

  it("provides a complete, positive rate matrix for every guest count", () => {
    for (const roomType of roomTypeSeeds) {
      const expectedCounts = Array.from({ length: roomType.maxGuests }, (_, index) => index + 1);
      const actualCounts = Object.keys(roomType.baseRatesMinor)
        .map(Number)
        .sort((a, b) => a - b);

      expect(actualCounts, roomType.slug).toEqual(expectedCounts);

      for (const count of expectedCounts) {
        const rate = roomType.baseRatesMinor[count];
        expect(Number.isInteger(rate), `${roomType.slug} @ ${count}`).toBe(true);
        expect(rate, `${roomType.slug} @ ${count}`).toBeGreaterThan(0);
      }

      expect(lowestNightlyRateMinor(roomType)).toBe(roomType.baseRatesMinor[1]);
      expect(roomType.amenities.length).toBeGreaterThanOrEqual(3);
    }
  });

  it("keeps offers and rate rules anchored to real room types", () => {
    const slugs = new Set(roomTypeSeeds.map((roomType) => roomType.slug));
    const roomTypeBySlug = new Map(roomTypeSeeds.map((roomType) => [roomType.slug, roomType]));

    for (const offer of demoOffers) {
      expect(offer.roomTypeSlugs.length).toBeGreaterThan(0);
      for (const slug of offer.roomTypeSlugs) {
        expect(slugs.has(slug), `${offer.name} -> ${slug}`).toBe(true);
      }
      const percent = Number(offer.discountPercent);
      expect(percent).toBeGreaterThan(0);
      expect(percent).toBeLessThanOrEqual(100);
      expect(offer.minNights).toBeGreaterThanOrEqual(1);
      expect(offer.validFrom <= offer.validTo).toBe(true);
    }

    for (const rule of demoRateRules) {
      const roomType = roomTypeBySlug.get(rule.roomTypeSlug);
      expect(roomType, rule.label).toBeDefined();
      if (!roomType) continue;

      expect(rule.startDate < rule.endDate).toBe(true);
      expect(Object.keys(rule.ratesMinor).map(Number).sort((a, b) => a - b)).toEqual(
        Array.from({ length: roomType.maxGuests }, (_, index) => index + 1),
      );
    }
  });
});
