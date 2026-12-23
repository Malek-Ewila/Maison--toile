import {
  and,
  asc,
  countDistinct,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  like,
  lt,
  or,
  sql,
} from "drizzle-orm";
import { db } from "@/db";
import {
  auditLogs,
  reservationNights,
  reservations,
  roomOccupancy,
  rooms,
  roomTypes,
  user,
} from "@/db/schema";
import { BookingValidationError } from "@/modules/booking/errors";
import { enumerateStayDates, parseStayDateToUtcMs } from "@/modules/booking/dates";

export const REVENUE_RESERVATION_STATUSES = ["confirmed", "checked_in", "checked_out"] as const;

export type DailyReportRow = {
  stayDate: string;
  bookedRoomNights: number;
  blockedRoomNights: number;
  occupancyPercent: number;
  netRoomRevenueMinor: number;
};

export type StayDateReport = {
  startDate: string;
  endDate: string;
  nights: number;
  roomCount: number;
  totalRoomNights: number;
  bookedRoomNights: number;
  blockedRoomNights: number;
  occupancyPercent: number;
  reservationCount: number;
  netRoomRevenueMinor: number;
  averageNetNightlyRateMinor: number;
  daily: DailyReportRow[];
};

function percentRounded(numerator: number, denominator: number): number {
  if (denominator <= 0) {
    return 0;
  }
  return Math.round((numerator / denominator) * 10_000) / 100;
}

/**
 * Operational report for a stay-date range [startDate, endDate).
 *
 * - Booked room-nights and net room revenue come from reservation_nights for
 *   confirmed, checked-in and checked-out reservations only. Pending holds,
 *   expired holds and cancelled reservations are excluded.
 * - Net room revenue is the stored per-night snapshot (base − discount),
 *   distributed across each stay date; it is not cash collected and excludes
 *   fees.
 * - Occupancy is booked reservation room-nights / (active sellable rooms ×
 *   nights). Blocks are reported separately and never counted as bookings.
 */
export async function getStayDateReport(input: {
  startDate: string;
  endDate: string;
}): Promise<StayDateReport> {
  const MS_PER_DAY = 86_400_000;
  const startMs = parseStayDateToUtcMs(input.startDate);
  const endMs = parseStayDateToUtcMs(input.endDate);
  if (startMs >= endMs) {
    throw new BookingValidationError("Report end date must be after start date.");
  }
  if (endMs - startMs > 366 * MS_PER_DAY) {
    throw new BookingValidationError("Reports are limited to a range of 366 nights.");
  }
  const dates = enumerateStayDates(input.startDate, input.endDate);
  const startDate = input.startDate;
  const endDate = input.endDate;

  const activeRoomRows = await db
    .select({ id: rooms.id })
    .from(rooms)
    .innerJoin(roomTypes, eq(roomTypes.id, rooms.roomTypeId))
    .where(and(eq(rooms.active, true), eq(roomTypes.active, true)));
  const roomCount = activeRoomRows.length;

  const [nightRows, blockedRows, reservationCountRows] = await Promise.all([
    db
      .select({
        stayDate: reservationNights.stayDate,
        bookedRoomNights: sql<string>`count(*)`,
        netRoomRevenueMinor: sql<string>`coalesce(sum(${reservationNights.netRateMinor}), 0)`,
      })
      .from(reservationNights)
      .innerJoin(reservations, eq(reservations.id, reservationNights.reservationId))
      .where(
        and(
          gte(reservationNights.stayDate, startDate),
          lt(reservationNights.stayDate, endDate),
          inArray(reservations.status, [...REVENUE_RESERVATION_STATUSES]),
        ),
      )
      .groupBy(reservationNights.stayDate),
    db
      .select({
        stayDate: roomOccupancy.stayDate,
        blockedRoomNights: sql<string>`count(*)`,
      })
      .from(roomOccupancy)
      .where(
        and(
          isNotNull(roomOccupancy.roomBlockId),
          gte(roomOccupancy.stayDate, startDate),
          lt(roomOccupancy.stayDate, endDate),
        ),
      )
      .groupBy(roomOccupancy.stayDate),
    db
      .select({
        reservationCount: countDistinct(reservations.id),
      })
      .from(reservationNights)
      .innerJoin(reservations, eq(reservations.id, reservationNights.reservationId))
      .where(
        and(
          gte(reservationNights.stayDate, startDate),
          lt(reservationNights.stayDate, endDate),
          inArray(reservations.status, [...REVENUE_RESERVATION_STATUSES]),
        ),
      ),
  ]);

  const nightByDate = new Map(
    nightRows.map((row) => [
      row.stayDate,
      {
        bookedRoomNights: Number(row.bookedRoomNights ?? 0),
        netRoomRevenueMinor: Number(row.netRoomRevenueMinor ?? 0),
      },
    ]),
  );
  const blockedByDate = new Map(
    blockedRows.map((row) => [row.stayDate, Number(row.blockedRoomNights ?? 0)]),
  );

  const daily: DailyReportRow[] = dates.map((stayDate) => {
    const night = nightByDate.get(stayDate);
    const bookedRoomNights = night?.bookedRoomNights ?? 0;
    return {
      stayDate,
      bookedRoomNights,
      blockedRoomNights: blockedByDate.get(stayDate) ?? 0,
      occupancyPercent: percentRounded(bookedRoomNights, roomCount),
      netRoomRevenueMinor: night?.netRoomRevenueMinor ?? 0,
    };
  });

  const bookedRoomNights = daily.reduce((sum, row) => sum + row.bookedRoomNights, 0);
  const blockedRoomNights = daily.reduce((sum, row) => sum + row.blockedRoomNights, 0);
  const netRoomRevenueMinor = daily.reduce((sum, row) => sum + row.netRoomRevenueMinor, 0);
  const totalRoomNights = roomCount * dates.length;

  return {
    startDate,
    endDate,
    nights: dates.length,
    roomCount,
    totalRoomNights,
    bookedRoomNights,
    blockedRoomNights,
    occupancyPercent: percentRounded(bookedRoomNights, totalRoomNights),
    reservationCount: Number(reservationCountRows[0]?.reservationCount ?? 0),
    netRoomRevenueMinor,
    averageNetNightlyRateMinor:
      bookedRoomNights > 0 ? Math.round(netRoomRevenueMinor / bookedRoomNights) : 0,
    daily,
  };
}

export type ActivityLogEntry = {
  id: string;
  actorType: "staff" | "system" | "guest";
  actorName: string | null;
  actorEmail: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  reservationId: string | null;
  summary: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: Date;
};

/** Cross-reservation append-only activity log for administrators. */
export async function listActivityLog(
  filter: { q?: string; action?: string; limit?: number } = {},
): Promise<ActivityLogEntry[]> {
  const query = (filter.q ?? "").trim().slice(0, 100);
  const action = (filter.action ?? "").trim().slice(0, 80);
  const limit = Math.min(200, Math.max(1, Math.trunc(filter.limit ?? 100)));
  const conditions = [];

  if (action) {
    conditions.push(eq(auditLogs.action, action));
  }
  if (query) {
    const pattern = `%${query.replace(/[%_\\]/g, "\\$&")}%`;
    conditions.push(
      or(
        like(auditLogs.action, pattern),
        like(auditLogs.entityType, pattern),
        like(auditLogs.summary, pattern),
        like(user.name, pattern),
        like(user.email, pattern),
      ),
    );
  }

  const base = db
    .select({
      id: auditLogs.id,
      actorType: auditLogs.actorType,
      actorName: user.name,
      actorEmail: user.email,
      action: auditLogs.action,
      entityType: auditLogs.entityType,
      entityId: auditLogs.entityId,
      reservationId: auditLogs.reservationId,
      summary: auditLogs.summary,
      metadata: auditLogs.metadata,
      createdAt: auditLogs.createdAt,
    })
    .from(auditLogs)
    .leftJoin(user, eq(user.id, auditLogs.actorUserId));

  const rows = conditions.length
    ? await base
        .where(and(...conditions))
        .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
        .limit(limit)
    : await base
        .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
        .limit(limit);

  return rows;
}

export async function listActivityActions(): Promise<string[]> {
  const rows = await db
    .selectDistinct({ action: auditLogs.action })
    .from(auditLogs)
    .orderBy(asc(auditLogs.action));
  return rows.map((row) => row.action);
}
