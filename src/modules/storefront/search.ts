import { isValidStayDate } from "@/modules/booking/dates";

/**
 * Guest storefront stay search.
 *
 * URL parameters are the only input. This module validates their shape and
 * calendar semantics only; hotel-local "today", availability and pricing stay
 * in the Day 2 kernel (`searchAvailability` / `priceStay`).
 */
export type RawSearchParams = Record<string, string | string[] | undefined>;

export const STAY_QUERY_PARAMS = {
  checkIn: "checkIn",
  checkOut: "checkOut",
  guests: "guests",
} as const;

/**
 * The largest party a single search may request. The hotel's largest room
 * sleeps four; allowing a little more lets the storefront explain which room
 * types are over capacity instead of rejecting the search outright.
 */
export const MAX_SEARCH_GUESTS = 12;

export type StayQuery = {
  checkInDate: string;
  checkOutDate: string;
  guestCount: number;
};

export type StayQueryParseResult =
  | { status: "empty" }
  | { status: "invalid"; message: string }
  | { status: "valid"; query: StayQuery };

export type StayFormDefaults = {
  checkIn: string;
  checkOut: string;
  guests: string;
};

type RawValue = { value: string; isArray: boolean };

function readRawValue(raw: RawSearchParams, key: string): RawValue {
  const value = raw[key];
  if (Array.isArray(value)) {
    return { value: "", isArray: true };
  }
  return { value: typeof value === "string" ? value.trim() : "", isArray: false };
}

export function parseStayQuery(raw: RawSearchParams): StayQueryParseResult {
  const checkIn = readRawValue(raw, STAY_QUERY_PARAMS.checkIn);
  const checkOut = readRawValue(raw, STAY_QUERY_PARAMS.checkOut);
  const guests = readRawValue(raw, STAY_QUERY_PARAMS.guests);

  if (checkIn.isArray || checkOut.isArray || guests.isArray) {
    return {
      status: "invalid",
      message: "Please provide one check-in date, one check-out date and one guest count.",
    };
  }

  const values = [checkIn.value, checkOut.value, guests.value];
  if (values.every((value) => value === "")) {
    return { status: "empty" };
  }

  if (values.some((value) => value === "")) {
    return {
      status: "invalid",
      message: "Choose both dates and the number of guests to see availability.",
    };
  }

  if (!isValidStayDate(checkIn.value)) {
    return { status: "invalid", message: "Enter a valid check-in date." };
  }
  if (!isValidStayDate(checkOut.value)) {
    return { status: "invalid", message: "Enter a valid check-out date." };
  }
  if (checkIn.value >= checkOut.value) {
    return { status: "invalid", message: "Check-out must be after check-in." };
  }

  if (!/^\d+$/.test(guests.value)) {
    return { status: "invalid", message: "Guests must be a whole number." };
  }

  const guestCount = Number(guests.value);
  if (guestCount < 1 || guestCount > MAX_SEARCH_GUESTS) {
    return {
      status: "invalid",
      message: `Choose between 1 and ${MAX_SEARCH_GUESTS} guests.`,
    };
  }

  return {
    status: "valid",
    query: {
      checkInDate: checkIn.value,
      checkOutDate: checkOut.value,
      guestCount,
    },
  };
}

export function stayQuerySearchParams(query: StayQuery): URLSearchParams {
  return new URLSearchParams({
    [STAY_QUERY_PARAMS.checkIn]: query.checkInDate,
    [STAY_QUERY_PARAMS.checkOut]: query.checkOutDate,
    [STAY_QUERY_PARAMS.guests]: String(query.guestCount),
  });
}

export function roomDetailHref(slug: string, query?: StayQuery | null): string {
  const path = `/rooms/${encodeURIComponent(slug)}`;
  if (!query) {
    return path;
  }
  return `${path}?${stayQuerySearchParams(query).toString()}`;
}

export function roomBookingHref(slug: string, query?: StayQuery | null): string {
  const path = `/rooms/${encodeURIComponent(slug)}/book`;
  if (!query) {
    return path;
  }
  return `${path}?${stayQuerySearchParams(query).toString()}`;
}

/** Values safe to hand to a date/number input while a guest corrects a search. */
export function stayFormDefaults(raw: RawSearchParams): StayFormDefaults {
  const checkIn = readRawValue(raw, STAY_QUERY_PARAMS.checkIn);
  const checkOut = readRawValue(raw, STAY_QUERY_PARAMS.checkOut);
  const guests = readRawValue(raw, STAY_QUERY_PARAMS.guests);

  return {
    checkIn:
      !checkIn.isArray && isValidStayDate(checkIn.value) ? checkIn.value : "",
    checkOut:
      !checkOut.isArray && isValidStayDate(checkOut.value) ? checkOut.value : "",
    guests:
      !guests.isArray && /^\d+$/.test(guests.value) ? guests.value : "",
  };
}
