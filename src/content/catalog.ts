/**
 * Demo catalogue for Maison Étoile.
 *
 * This is the single source of truth for the seeded 18 rooms, their
 * occupancy-based nightly rate matrices, and the example offer / rate rule.
 * It is imported by `scripts/seed.ts` and by the Day 1 landing page so the
 * marketing preview and the database never drift apart.
 *
 * Rates are integer minor units (piastres): EGP 6,200.00 = 620_000.
 */

export type MotifKey = "arch" | "zellige" | "star" | "palm" | "terrace";

export type RoomTypeSeed = {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  maxGuests: number;
  amenities: string[];
  sortOrder: number;
  roomLabels: string[];
  /** Exact guest count (1..maxGuests) -> nightly rate in piastres. */
  baseRatesMinor: Record<number, number>;
  motif: MotifKey;
};

export const roomTypeSeeds: readonly RoomTypeSeed[] = [
  {
    slug: "jasmine-classic",
    name: "Jasmine Classic",
    tagline: "Garden-side calm",
    description:
      "Our quietest rooms face the courtyard garden, with shuttered windows, a writing desk and a bed dressed in handwoven Egyptian cotton.",
    maxGuests: 2,
    amenities: [
      "Garden outlook",
      "Handwoven cotton linens",
      "Rainfall shower",
      "Writing desk",
      "Filtered still water",
    ],
    sortOrder: 1,
    roomLabels: ["101", "102", "103", "104", "105"],
    baseRatesMinor: { 1: 620_000, 2: 690_000 },
    motif: "zellige",
  },
  {
    slug: "nile-view-deluxe",
    name: "Nile View Deluxe",
    tagline: "River light, all afternoon",
    description:
      "Corner rooms on the upper floors with a Juliet balcony, a deep armchair and an unhurried view of the Nile.",
    maxGuests: 3,
    amenities: [
      "Juliet balcony",
      "Nile-view windows",
      "Deep soaking tub",
      "Nespresso machine",
      "Evening turndown",
    ],
    sortOrder: 2,
    roomLabels: ["201", "202", "203", "204", "205"],
    baseRatesMinor: { 1: 850_000, 2: 940_000, 3: 1_020_000 },
    motif: "arch",
  },
  {
    slug: "courtyard-suite",
    name: "Courtyard Suite",
    tagline: "A room for lingering",
    description:
      "A separate sitting room opens onto the arcaded courtyard — made for slow breakfasts, long letters and late conversations.",
    maxGuests: 3,
    amenities: [
      "Separate sitting room",
      "Arcaded courtyard view",
      "Walk-in rain shower",
      "Console fireplace",
      "Butler service on request",
    ],
    sortOrder: 3,
    roomLabels: ["301", "302", "303", "304"],
    baseRatesMinor: { 1: 1_150_000, 2: 1_260_000, 3: 1_350_000 },
    motif: "star",
  },
  {
    slug: "levantine-family-suite",
    name: "Levantine Family Suite",
    tagline: "Two rooms, one story",
    description:
      "Two connected chambers with a shared dining nook, patterned tile floors and space for the whole family to exhale.",
    maxGuests: 4,
    amenities: [
      "Two connected chambers",
      "Dining nook",
      "Two marble bathrooms",
      "Child-size robes",
      "Family breakfast credit",
    ],
    sortOrder: 4,
    roomLabels: ["401", "402"],
    baseRatesMinor: { 1: 1_450_000, 2: 1_550_000, 3: 1_660_000, 4: 1_760_000 },
    motif: "palm",
  },
  {
    slug: "atelier-terrace-suite",
    name: "Atelier Terrace Suite",
    tagline: "The skyline, privately",
    description:
      "The top-floor retreat: a sunlit studio, a private terrace planted with jasmine and brass lanterns, and the call to prayer drifting across the rooftops.",
    maxGuests: 2,
    amenities: [
      "Private planted terrace",
      "Outdoor rain shower",
      "Dedicated workspace",
      "Record player & library",
      "Complimentary minibar",
    ],
    sortOrder: 5,
    roomLabels: ["501", "502"],
    baseRatesMinor: { 1: 1_680_000, 2: 1_810_000 },
    motif: "terrace",
  },
];

export type OfferSeed = {
  name: string;
  description: string;
  /** Decimal string as stored in DECIMAL(5,2). */
  discountPercent: string;
  minNights: number;
  validFrom: string;
  validTo: string;
  active: boolean;
  roomTypeSlugs: readonly string[];
};

export const demoOffers: readonly OfferSeed[] = [
  {
    name: "Golden Hour — Suites for Three Nights",
    description:
      "Ten percent off stays of three nights or more in the Courtyard Suite or Atelier Terrace Suite.",
    discountPercent: "10.00",
    minNights: 3,
    validFrom: "2026-12-01",
    validTo: "2027-12-31",
    active: true,
    roomTypeSlugs: ["courtyard-suite", "atelier-terrace-suite"],
  },
];

export type RateRuleSeed = {
  roomTypeSlug: string;
  label: string;
  startDate: string;
  endDate: string;
  ratesMinor: Record<number, number>;
};

export const demoRateRules: readonly RateRuleSeed[] = [
  {
    roomTypeSlug: "nile-view-deluxe",
    label: "Winter Peak 2026–27",
    startDate: "2026-12-20",
    endDate: "2027-01-10",
    ratesMinor: { 1: 1_020_000, 2: 1_128_000, 3: 1_224_000 },
  },
];

export const totalRoomCount = roomTypeSeeds.reduce(
  (total, roomType) => total + roomType.roomLabels.length,
  0,
);

export function lowestNightlyRateMinor(roomType: RoomTypeSeed): number {
  return Math.min(...Object.values(roomType.baseRatesMinor));
}
