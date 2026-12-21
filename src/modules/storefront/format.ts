import { parseStayDateToUtcMs } from "@/modules/booking/dates";

const fullDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const dayOnly = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  timeZone: "UTC",
});

const monthOnly = new Intl.DateTimeFormat("en-GB", {
  month: "short",
  timeZone: "UTC",
});

const yearOnly = new Intl.DateTimeFormat("en-GB", {
  year: "numeric",
  timeZone: "UTC",
});

const percentFormat = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 2,
});

/** Calendar dates are timezone-free; format them in UTC so they never shift. */
export function formatStayDate(value: string): string {
  return fullDate.format(new Date(parseStayDateToUtcMs(value)));
}

export function formatStayRange(checkInDate: string, checkOutDate: string): string {
  const start = new Date(parseStayDateToUtcMs(checkInDate));
  const end = new Date(parseStayDateToUtcMs(checkOutDate));

  if (yearOnly.format(start) !== yearOnly.format(end)) {
    return `${fullDate.format(start)} – ${fullDate.format(end)}`;
  }

  if (monthOnly.format(start) !== monthOnly.format(end)) {
    return `${dayOnly.format(start)} ${monthOnly.format(start)} – ${dayOnly.format(end)} ${monthOnly.format(end)} ${yearOnly.format(end)}`;
  }

  return `${dayOnly.format(start)}–${dayOnly.format(end)} ${monthOnly.format(end)} ${yearOnly.format(end)}`;
}

export function formatGuests(count: number): string {
  return `${count} ${count === 1 ? "guest" : "guests"}`;
}

export function formatNights(count: number): string {
  return `${count} ${count === 1 ? "night" : "nights"}`;
}

export function formatPercent(value: string | number): string {
  const numeric = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(numeric)) {
    return String(value);
  }
  return `${percentFormat.format(numeric)}%`;
}
