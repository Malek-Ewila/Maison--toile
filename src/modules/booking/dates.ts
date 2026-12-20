import { BookingValidationError } from "./errors";

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

/**
 * Stay dates are calendar dates (`YYYY-MM-DD`) with no timezone. All arithmetic
 * is done in UTC so DST changes in Africa/Cairo can never shift a night.
 */
export function parseStayDateToUtcMs(value: string): number {
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) {
    throw new BookingValidationError(`Invalid stay date "${value}"; expected YYYY-MM-DD.`);
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new BookingValidationError(`Invalid calendar date "${value}".`);
  }

  return date.getTime();
}

export function isValidStayDate(value: string): boolean {
  try {
    parseStayDateToUtcMs(value);
    return true;
  } catch {
    return false;
  }
}

export function isoDateFromUtcMs(utcMs: number): string {
  const date = new Date(utcMs);
  const year = String(date.getUTCFullYear()).padStart(4, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function addDaysToStayDate(value: string, days: number): string {
  return isoDateFromUtcMs(parseStayDateToUtcMs(value) + days * MS_PER_DAY);
}

export function assertStayRange(checkInDate: string, checkOutDate: string): void {
  const start = parseStayDateToUtcMs(checkInDate);
  const end = parseStayDateToUtcMs(checkOutDate);
  if (start >= end) {
    throw new BookingValidationError("Check-out date must be after check-in date.");
  }
}

export function enumerateStayDates(checkInDate: string, checkOutDate: string): string[] {
  const start = parseStayDateToUtcMs(checkInDate);
  const end = parseStayDateToUtcMs(checkOutDate);
  if (start >= end) {
    throw new BookingValidationError("Check-out date must be after check-in date.");
  }

  const dates: string[] = [];
  for (let cursor = start; cursor < end; cursor += MS_PER_DAY) {
    dates.push(isoDateFromUtcMs(cursor));
  }
  return dates;
}

/** Current calendar date in the hotel's timezone, formatted as YYYY-MM-DD. */
export function hotelDateString(now: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const lookup = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";

  return `${lookup("year")}-${lookup("month")}-${lookup("day")}`;
}

/**
 * MySQL TIMESTAMP columns in the Day 1 schema have second precision. Round the
 * application clock once at service entry so the values written to the database
 * and the values used for hold-expiry comparisons are identical.
 */
export function normalizeBookingTimestamp(date: Date): Date {
  return new Date(Math.round(date.getTime() / 1000) * 1000);
}
