import { describe, expect, it } from "vitest";
import type { AvailabilitySearchResult } from "@/modules/booking/availability";
import type { StayQuote } from "@/modules/pricing/pricing";
import type { StorefrontRoomType } from "@/modules/storefront/catalog";
import {
  formatGuests,
  formatNights,
  formatPercent,
  formatStayDate,
  formatStayRange,
} from "@/modules/storefront/format";
import {
  parseStayQuery,
  roomDetailHref,
  stayFormDefaults,
} from "@/modules/storefront/search";
import { resolveRoomStayState } from "@/modules/storefront/stay-state";

describe("parseStayQuery", () => {
  it("treats absent or blank stay parameters as an empty search", () => {
    expect(parseStayQuery({})).toEqual({ status: "empty" });
    expect(parseStayQuery({ checkIn: "", checkOut: "  ", guests: "" })).toEqual({
      status: "empty",
    });
  });

  it("parses a complete, valid stay", () => {
    expect(
      parseStayQuery({
        checkIn: "2026-12-20",
        checkOut: "2026-12-23",
        guests: " 2 ",
      }),
    ).toEqual({
      status: "valid",
      query: {
        checkInDate: "2026-12-20",
        checkOutDate: "2026-12-23",
        guestCount: 2,
      },
    });
  });

  it("rejects partial searches", () => {
    const result = parseStayQuery({ checkIn: "2026-12-20" });
    expect(result.status).toBe("invalid");
  });

  it("rejects impossible calendar dates", () => {
    expect(
      parseStayQuery({
        checkIn: "2026-02-30",
        checkOut: "2026-03-02",
        guests: "2",
      }),
    ).toMatchObject({ status: "invalid", message: "Enter a valid check-in date." });
  });

  it("requires check-out to be after check-in", () => {
    for (const checkOut of ["2026-12-20", "2026-12-19"]) {
      expect(
        parseStayQuery({
          checkIn: "2026-12-20",
          checkOut,
          guests: "2",
        }),
      ).toMatchObject({ status: "invalid", message: "Check-out must be after check-in." });
    }
  });

  it("rejects non-integer and out-of-range guest counts", () => {
    for (const guests of ["0", "-1", "1.5", "abc", "13"]) {
      expect(
        parseStayQuery({
          checkIn: "2026-12-20",
          checkOut: "2026-12-23",
          guests,
        }).status,
      ).toBe("invalid");
    }

    expect(
      parseStayQuery({
        checkIn: "2026-12-20",
        checkOut: "2026-12-23",
        guests: "12",
      }).status,
    ).toBe("valid");
  });

  it("rejects repeated parameters", () => {
    expect(
      parseStayQuery({
        checkIn: ["2026-12-20", "2026-12-21"],
        checkOut: "2026-12-23",
        guests: "2",
      }).status,
    ).toBe("invalid");
  });
});

describe("stayFormDefaults", () => {
  it("keeps valid values and blanks malformed ones so the inputs stay usable", () => {
    expect(
      stayFormDefaults({
        checkIn: "2026-02-30",
        checkOut: "2026-12-23",
        guests: "two",
      }),
    ).toEqual({
      checkIn: "",
      checkOut: "2026-12-23",
      guests: "",
    });
  });
});

describe("roomDetailHref", () => {
  it("preserves a valid stay query on room links", () => {
    expect(roomDetailHref("courtyard-suite")).toBe("/rooms/courtyard-suite");
    expect(
      roomDetailHref("courtyard-suite", {
        checkInDate: "2026-12-20",
        checkOutDate: "2026-12-23",
        guestCount: 2,
      }),
    ).toBe("/rooms/courtyard-suite?checkIn=2026-12-20&checkOut=2026-12-23&guests=2");
  });
});

describe("stay formatting", () => {
  it("formats calendar dates without shifting timezone", () => {
    expect(formatStayDate("2026-12-20")).toBe("20 Dec 2026");
  });

  it("formats compact ranges within a month, across months and across years", () => {
    expect(formatStayRange("2026-12-20", "2026-12-23")).toBe("20–23 Dec 2026");
    expect(formatStayRange("2026-11-28", "2026-12-03")).toBe("28 Nov – 3 Dec 2026");
    expect(formatStayRange("2026-12-28", "2027-01-03")).toBe("28 Dec 2026 – 3 Jan 2027");
  });

  it("formats counts and percentages for display", () => {
    expect(formatGuests(1)).toBe("1 guest");
    expect(formatGuests(2)).toBe("2 guests");
    expect(formatNights(1)).toBe("1 night");
    expect(formatNights(3)).toBe("3 nights");
    expect(formatPercent("25.00")).toBe("25%");
    expect(formatPercent(10)).toBe("10%");
  });
});

describe("resolveRoomStayState", () => {
  const roomType = {
    id: "rt-1",
    slug: "jasmine-classic",
    name: "Jasmine Classic",
    description: "",
    maxGuests: 2,
    amenities: [],
    sortOrder: 1,
    roomCount: 2,
    roomLabels: ["101", "102"],
    lowestNightlyRateMinor: 620_000,
    photos: [],
    tagline: null,
    motif: "zellige",
  } satisfies StorefrontRoomType;

  const baseQuery = {
    checkInDate: "2026-12-20",
    checkOutDate: "2026-12-23",
    guestCount: 2,
  };

  const quote = { totalMinor: 2_070_000 } as unknown as StayQuote;

  function resultWith(availableRoomCount: number): AvailabilitySearchResult {
    return {
      checkInDate: baseQuery.checkInDate,
      checkOutDate: baseQuery.checkOutDate,
      guestCount: baseQuery.guestCount,
      nightCount: 3,
      roomTypes: [
        {
          roomType: {
            id: roomType.id,
            slug: roomType.slug,
            name: roomType.name,
            description: roomType.description,
            maxGuests: roomType.maxGuests,
            amenities: roomType.amenities,
          },
          availableRoomCount,
          availableRooms: [],
          quote,
        },
      ],
    };
  }

  it("reports over-capacity before availability, even if the kernel omitted the type", () => {
    expect(
      resolveRoomStayState(roomType, { ...baseQuery, guestCount: 3 }, resultWith(2)),
    ).toEqual({ kind: "over-capacity", maxGuests: 2 });

    expect(
      resolveRoomStayState(roomType, { ...baseQuery, guestCount: 3 }, null),
    ).toEqual({ kind: "over-capacity", maxGuests: 2 });
  });

  it("reports unavailable when no room is free or the type is absent", () => {
    expect(resolveRoomStayState(roomType, baseQuery, resultWith(0))).toEqual({
      kind: "unavailable",
      maxGuests: 2,
    });
    expect(resolveRoomStayState(roomType, baseQuery, null)).toEqual({
      kind: "unavailable",
      maxGuests: 2,
    });

    const otherTypeResult = resultWith(2);
    otherTypeResult.roomTypes[0].roomType.id = "rt-other";
    expect(resolveRoomStayState(roomType, baseQuery, otherTypeResult)).toEqual({
      kind: "unavailable",
      maxGuests: 2,
    });
  });

  it("returns the kernel quote when the room is available", () => {
    expect(resolveRoomStayState(roomType, baseQuery, resultWith(2))).toEqual({
      kind: "available",
      availableRoomCount: 2,
      quote,
    });
  });
});
