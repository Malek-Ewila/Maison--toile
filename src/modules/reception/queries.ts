import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  like,
  lt,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { db } from "@/db";
import {
  auditLogs,
  cancellationRequests,
  payments,
  reservationNights,
  reservations,
  roomBlocks,
  roomOccupancy,
  rooms,
  roomTypes,
  reservationStatusValues,
  user,
  type CancellationRequestStatus,
  type PaymentStatus,
  type RefundDecision,
  type ReservationSource,
  type ReservationStatus,
} from "@/db/schema";
import {
  addDaysToStayDate,
  hotelDateString,
  isValidStayDate,
} from "@/modules/booking/dates";
import { releaseExpiredHolds } from "@/modules/booking/holds";
import { getBookingSettings } from "@/modules/settings/service";

export type ReceptionReservationSummary = {
  id: string;
  reference: string;
  status: ReservationStatus;
  source: ReservationSource;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  guestCount: number;
  checkInDate: string;
  checkOutDate: string;
  roomId: string;
  roomLabel: string;
  roomTypeId: string;
  roomTypeName: string;
  totalMinor: number;
  depositDueMinor: number;
  currency: string;
  createdAt: Date;
  confirmedAt: Date | null;
  checkedInAt: Date | null;
  cancelledAt: Date | null;
  specialRequests: string | null;
};

const reservationSummaryColumns = {
  id: reservations.id,
  reference: reservations.reference,
  status: reservations.status,
  source: reservations.source,
  guestName: reservations.guestName,
  guestEmail: reservations.guestEmail,
  guestPhone: reservations.guestPhone,
  guestCount: reservations.guestCount,
  checkInDate: reservations.checkInDate,
  checkOutDate: reservations.checkOutDate,
  roomId: reservations.roomId,
  roomLabel: rooms.label,
  roomTypeId: reservations.roomTypeId,
  roomTypeName: roomTypes.name,
  totalMinor: reservations.totalMinor,
  depositDueMinor: reservations.depositDueMinor,
  currency: reservations.currency,
  createdAt: reservations.createdAt,
  confirmedAt: reservations.confirmedAt,
  checkedInAt: reservations.checkedInAt,
  cancelledAt: reservations.cancelledAt,
  specialRequests: reservations.specialRequests,
};

export type CancellationQueueItem = {
  requestId: string;
  reservationId: string;
  reference: string;
  reservationStatus: ReservationStatus;
  status: CancellationRequestStatus;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  roomLabel: string;
  roomTypeName: string;
  checkInDate: string;
  checkOutDate: string;
  totalMinor: number;
  depositDueMinor: number;
  guestReason: string | null;
  createdAt: Date;
  initiatedBy: "guest" | "staff";
  paidMinor: number;
};

export type ReviewedCancellationItem = CancellationQueueItem & {
  status: Exclude<CancellationRequestStatus, "submitted">;
  reviewedAt: Date | null;
  reviewedByName: string | null;
  staffReason: string | null;
  refundDecision: RefundDecision | null;
  refundAmountMinor: number | null;
  refundStatus: string | null;
};

export type ReceptionTodayDashboard = {
  today: string;
  timezone: string;
  arrivals: ReceptionReservationSummary[];
  departures: ReceptionReservationSummary[];
  inHouse: ReceptionReservationSummary[];
  pendingCancellations: CancellationQueueItem[];
};

async function loadReservationSummaries(
  where: SQL | undefined,
  direction: "asc" | "desc" = "asc",
): Promise<ReceptionReservationSummary[]> {
  const base = db
    .select(reservationSummaryColumns)
    .from(reservations)
    .innerJoin(rooms, eq(rooms.id, reservations.roomId))
    .innerJoin(roomTypes, eq(roomTypes.id, reservations.roomTypeId));

  const query = where ? base.where(where) : base;
  return direction === "asc"
    ? query.orderBy(asc(reservations.checkInDate), asc(reservations.reference))
    : query.orderBy(desc(reservations.createdAt), desc(reservations.reference));
}

async function fetchCancellationQueueRows(
  options: {
    statuses: ReadonlyArray<CancellationRequestStatus>;
    limit?: number;
    order: "asc" | "desc";
    newestBy: "createdAt" | "reviewedAt";
  },
): Promise<
  Array<
    Omit<CancellationQueueItem, "paidMinor"> & {
      status: CancellationRequestStatus;
      reviewedAt: Date | null;
      reviewedByName: string | null;
      reviewedByEmail: string | null;
      staffReason: string | null;
      refundDecision: RefundDecision | null;
      refundAmountMinor: number | null;
      refundStatus: string | null;
    }
  >
> {
  const base = db
    .select({
      requestId: cancellationRequests.id,
      reservationId: cancellationRequests.reservationId,
      reference: reservations.reference,
      reservationStatus: reservations.status,
      guestName: reservations.guestName,
      guestEmail: reservations.guestEmail,
      guestPhone: reservations.guestPhone,
      roomLabel: rooms.label,
      roomTypeName: roomTypes.name,
      checkInDate: reservations.checkInDate,
      checkOutDate: reservations.checkOutDate,
      totalMinor: reservations.totalMinor,
      depositDueMinor: reservations.depositDueMinor,
      guestReason: cancellationRequests.guestReason,
      createdAt: cancellationRequests.createdAt,
      initiatedBy: cancellationRequests.initiatedBy,
      status: cancellationRequests.status,
      reviewedAt: cancellationRequests.reviewedAt,
      reviewedByName: user.name,
      reviewedByEmail: user.email,
      staffReason: cancellationRequests.staffReason,
      refundDecision: cancellationRequests.refundDecision,
      refundAmountMinor: cancellationRequests.refundAmountMinor,
      refundStatus: cancellationRequests.refundStatus,
    })
    .from(cancellationRequests)
    .innerJoin(reservations, eq(reservations.id, cancellationRequests.reservationId))
    .innerJoin(rooms, eq(rooms.id, reservations.roomId))
    .innerJoin(roomTypes, eq(roomTypes.id, reservations.roomTypeId))
    .leftJoin(user, eq(user.id, cancellationRequests.reviewedByUserId))
    .where(
      options.statuses.length === 1
        ? eq(cancellationRequests.status, options.statuses[0])
        : inArray(cancellationRequests.status, [...options.statuses]),
    );

  const ordered =
    options.newestBy === "createdAt"
      ? base.orderBy(
          options.order === "asc" ? asc(cancellationRequests.createdAt) : desc(cancellationRequests.createdAt),
        )
      : base.orderBy(
          options.order === "asc"
            ? asc(cancellationRequests.reviewedAt)
            : desc(cancellationRequests.reviewedAt),
        );

  const rows = options.limit ? await ordered.limit(options.limit) : await ordered;
  return rows;
}

async function attachPaidAmounts<T extends { reservationId: string }>(
  rows: T[],
): Promise<Array<T & { paidMinor: number }>> {
  const reservationIds = Array.from(new Set(rows.map((row) => row.reservationId)));
  if (reservationIds.length === 0) {
    return rows.map((row) => ({ ...row, paidMinor: 0 }));
  }

  const paidRows = await db
    .select({
      reservationId: payments.reservationId,
      paidMinor: sql<string>`coalesce(sum(${payments.amountMinor}), 0)`,
    })
    .from(payments)
    .where(
      and(
        inArray(payments.reservationId, reservationIds),
        eq(payments.status, "succeeded"),
      ),
    )
    .groupBy(payments.reservationId);

  const paidByReservation = new Map(
    paidRows.map((row) => [row.reservationId, Number(row.paidMinor ?? 0)]),
  );
  return rows.map((row) => ({
    ...row,
    paidMinor: paidByReservation.get(row.reservationId) ?? 0,
  }));
}

export async function listPendingCancellations(
  options: { now?: Date } = {},
): Promise<CancellationQueueItem[]> {
  await releaseExpiredHolds({ now: options.now });
  const rows = await fetchCancellationQueueRows({
    statuses: ["submitted"],
    order: "asc",
    newestBy: "createdAt",
  });
  return attachPaidAmounts(rows);
}

export async function listCancellationQueue(
  options: { now?: Date } = {},
): Promise<{
  submitted: CancellationQueueItem[];
  reviewed: ReviewedCancellationItem[];
}> {
  await releaseExpiredHolds({ now: options.now });
  const [submittedRows, reviewedRows] = await Promise.all([
    fetchCancellationQueueRows({
      statuses: ["submitted"],
      order: "asc",
      newestBy: "createdAt",
    }),
    fetchCancellationQueueRows({
      statuses: ["approved", "declined"],
      order: "desc",
      newestBy: "reviewedAt",
      limit: 20,
    }),
  ]);
  const [submitted, reviewed] = await Promise.all([
    attachPaidAmounts(submittedRows),
    attachPaidAmounts(reviewedRows),
  ]);
  return {
    submitted,
    reviewed: reviewed.map((row) => ({
      ...row,
      status: row.status as Exclude<CancellationRequestStatus, "submitted">,
    })),
  };
}

export async function loadReceptionToday(
  options: { now?: Date } = {},
): Promise<ReceptionTodayDashboard> {
  const now = options.now ?? new Date();
  await releaseExpiredHolds({ now });
  const settings = await getBookingSettings(db);
  const today = hotelDateString(now, settings.hotelTimezone);

  const [arrivals, departures, inHouse, pendingCancellations] = await Promise.all([
    loadReservationSummaries(
      and(
        eq(reservations.status, "confirmed"),
        lte(reservations.checkInDate, today),
      ),
      "asc",
    ),
    loadReservationSummaries(
      and(
        eq(reservations.status, "checked_in"),
        lte(reservations.checkOutDate, today),
      ),
      "asc",
    ),
    loadReservationSummaries(eq(reservations.status, "checked_in"), "asc"),
    listPendingCancellations({ now }),
  ]);

  return {
    today,
    timezone: settings.hotelTimezone,
    arrivals,
    departures,
    inHouse,
    pendingCancellations,
  };
}

export async function searchReceptionReservations(
  filter: { q?: string; status?: string },
  options: { now?: Date } = {},
): Promise<{
  query: string;
  status: string;
  results: ReceptionReservationSummary[];
}> {
  await releaseExpiredHolds({ now: options.now });
  const query = (filter.q ?? "").trim().slice(0, 100);
  const status = filter.status && (reservationStatusValues as readonly string[]).includes(filter.status)
    ? filter.status
    : "";

  const conditions = [];
  if (query) {
    const pattern = `%${query.replace(/[%_]/g, "\\$&")}%`;
    conditions.push(
      or(
        like(reservations.reference, pattern),
        like(reservations.guestName, pattern),
        like(reservations.guestEmail, pattern),
        like(reservations.guestPhone, pattern),
      ),
    );
  }
  if (status) {
    conditions.push(eq(reservations.status, status as ReservationStatus));
  }

  const base = db
    .select(reservationSummaryColumns)
    .from(reservations)
    .innerJoin(rooms, eq(rooms.id, reservations.roomId))
    .innerJoin(roomTypes, eq(roomTypes.id, reservations.roomTypeId));

  const rows = conditions.length
    ? await base
        .where(and(...conditions))
        .orderBy(desc(reservations.createdAt), desc(reservations.reference))
        .limit(100)
    : await base
        .orderBy(desc(reservations.createdAt), desc(reservations.reference))
        .limit(100);

  return { query, status, results: rows };
}

export type ReservationDetail = {
  reservation: ReceptionReservationSummary & {
    roomTypeId: string;
    subtotalMinor: number;
    discountMinor: number;
    feesMinor: number;
    depositRatePercent: string;
    offerId: string | null;
    offerName: string | null;
    holdExpiresAt: Date | null;
    confirmedAt: Date | null;
    checkedInAt: Date | null;
    checkedOutAt: Date | null;
    cancelledAt: Date | null;
    cancellationPolicyText: string;
    specialRequests: string | null;
    createdByUserId: string | null;
    updatedByUserId: string | null;
    createdAt: Date;
    updatedAt: Date;
  };
  nights: Array<{
    stayDate: string;
    guestCount: number;
    baseRateMinor: number;
    discountMinor: number;
    netRateMinor: number;
    rateLabel: string | null;
    offerName: string | null;
  }>;
  payments: Array<{
    id: string;
    provider: string;
    status: PaymentStatus;
    amountMinor: number;
    failureReason: string | null;
    createdAt: Date;
    processedAt: Date | null;
  }>;
  cancellations: Array<{
    id: string;
    initiatedBy: "guest" | "staff";
    guestReason: string | null;
    status: CancellationRequestStatus;
    staffReason: string | null;
    reviewedAt: Date | null;
    reviewedByName: string | null;
    refundDecision: RefundDecision | null;
    refundAmountMinor: number | null;
    refundStatus: string | null;
    createdAt: Date;
  }>;
  audit: Array<{
    id: string;
    action: string;
    actorType: "staff" | "system" | "guest";
    actorName: string | null;
    actorEmail: string | null;
    summary: string | null;
    createdAt: Date;
  }>;
};

export async function loadReservationDetail(
  reservationId: string,
  options: { now?: Date } = {},
): Promise<ReservationDetail | null> {
  await releaseExpiredHolds({ now: options.now });

  const [row] = await db
    .select({
      ...reservationSummaryColumns,
      subtotalMinor: reservations.subtotalMinor,
      discountMinor: reservations.discountMinor,
      feesMinor: reservations.feesMinor,
      depositRatePercent: reservations.depositRatePercent,
      offerId: reservations.offerId,
      offerName: reservations.offerName,
      holdExpiresAt: reservations.holdExpiresAt,
      checkedOutAt: reservations.checkedOutAt,
      cancellationPolicyText: reservations.cancellationPolicyText,
      createdByUserId: reservations.createdByUserId,
      updatedByUserId: reservations.updatedByUserId,
      updatedAt: reservations.updatedAt,
    })
    .from(reservations)
    .innerJoin(rooms, eq(rooms.id, reservations.roomId))
    .innerJoin(roomTypes, eq(roomTypes.id, reservations.roomTypeId))
    .where(eq(reservations.id, reservationId))
    .limit(1);

  if (!row) {
    return null;
  }

  const [nightRows, paymentRows, cancellationRows, auditRows] = await Promise.all([
    db
      .select({
        stayDate: reservationNights.stayDate,
        guestCount: reservationNights.guestCount,
        baseRateMinor: reservationNights.baseRateMinor,
        discountMinor: reservationNights.discountMinor,
        netRateMinor: reservationNights.netRateMinor,
        rateLabel: reservationNights.rateLabel,
        offerName: reservationNights.offerName,
      })
      .from(reservationNights)
      .where(eq(reservationNights.reservationId, reservationId))
      .orderBy(asc(reservationNights.stayDate)),
    db
      .select({
        id: payments.id,
        provider: payments.provider,
        status: payments.status,
        amountMinor: payments.amountMinor,
        failureReason: payments.failureReason,
        createdAt: payments.createdAt,
        processedAt: payments.processedAt,
      })
      .from(payments)
      .where(eq(payments.reservationId, reservationId))
      .orderBy(desc(payments.createdAt), desc(payments.id)),
    db
      .select({
        id: cancellationRequests.id,
        initiatedBy: cancellationRequests.initiatedBy,
        guestReason: cancellationRequests.guestReason,
        status: cancellationRequests.status,
        staffReason: cancellationRequests.staffReason,
        reviewedAt: cancellationRequests.reviewedAt,
        reviewedByName: user.name,
        refundDecision: cancellationRequests.refundDecision,
        refundAmountMinor: cancellationRequests.refundAmountMinor,
        refundStatus: cancellationRequests.refundStatus,
        createdAt: cancellationRequests.createdAt,
      })
      .from(cancellationRequests)
      .leftJoin(user, eq(user.id, cancellationRequests.reviewedByUserId))
      .where(eq(cancellationRequests.reservationId, reservationId))
      .orderBy(desc(cancellationRequests.createdAt), desc(cancellationRequests.id)),
    db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        actorType: auditLogs.actorType,
        actorName: user.name,
        actorEmail: user.email,
        summary: auditLogs.summary,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .leftJoin(user, eq(user.id, auditLogs.actorUserId))
      .where(eq(auditLogs.reservationId, reservationId))
      .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
      .limit(100),
  ]);

  return {
    reservation: row,
    nights: nightRows,
    payments: paymentRows,
    cancellations: cancellationRows,
    audit: auditRows,
  };
}

export type ModifiableRoomType = {
  id: string;
  name: string;
  maxGuests: number;
  active: boolean;
  rooms: Array<{ id: string; label: string; active: boolean }>;
};

export async function loadBookableInventory(): Promise<ModifiableRoomType[]> {
  const [types, roomRows] = await Promise.all([
    db
      .select({
        id: roomTypes.id,
        name: roomTypes.name,
        maxGuests: roomTypes.maxGuests,
        active: roomTypes.active,
        sortOrder: roomTypes.sortOrder,
      })
      .from(roomTypes)
      .orderBy(asc(roomTypes.sortOrder), asc(roomTypes.name)),
    db
      .select({
        id: rooms.id,
        label: rooms.label,
        roomTypeId: rooms.roomTypeId,
        active: rooms.active,
      })
      .from(rooms)
      .orderBy(asc(rooms.label), asc(rooms.id)),
  ]);

  return types.map((type) => ({
    id: type.id,
    name: type.name,
    maxGuests: type.maxGuests,
    active: type.active,
    rooms: roomRows
      .filter((room) => room.roomTypeId === type.id)
      .map((room) => ({ id: room.id, label: room.label, active: room.active })),
  }));
}

export type CalendarCellKind =
  | "available"
  | "held"
  | "booked"
  | "in_house"
  | "stayed"
  | "blocked"
  | "inactive";

export type RoomCalendarCell = {
  stayDate: string;
  kind: CalendarCellKind;
  reservationId: string | null;
  reference: string | null;
  guestName: string | null;
  label: string | null;
};

export type RoomCalendar = {
  startDate: string;
  endDate: string;
  days: number;
  dates: string[];
  rooms: Array<{
    id: string;
    label: string;
    active: boolean;
    roomTypeId: string;
    roomTypeName: string;
    cells: RoomCalendarCell[];
  }>;
};

export async function loadRoomCalendar(
  input: { startDate?: string; days?: number } = {},
  options: { now?: Date } = {},
): Promise<RoomCalendar> {
  const now = options.now ?? new Date();
  await releaseExpiredHolds({ now });
  const settings = await getBookingSettings(db);
  const today = hotelDateString(now, settings.hotelTimezone);

  const startDate =
    input.startDate && isValidStayDate(input.startDate) ? input.startDate : today;
  const requestedDays = input.days ?? 14;
  const days = Math.min(31, Math.max(1, Number.isFinite(requestedDays) ? Math.trunc(requestedDays) : 14));
  const endDate = addDaysToStayDate(startDate, days);
  const dates = Array.from({ length: days }, (_, index) =>
    addDaysToStayDate(startDate, index),
  );

  const roomRows = await db
    .select({
      id: rooms.id,
      label: rooms.label,
      active: rooms.active,
      roomTypeId: rooms.roomTypeId,
      roomTypeName: roomTypes.name,
      sortOrder: roomTypes.sortOrder,
    })
    .from(rooms)
    .innerJoin(roomTypes, eq(roomTypes.id, rooms.roomTypeId))
    .orderBy(asc(roomTypes.sortOrder), asc(rooms.label), asc(rooms.id));

  const roomIds = roomRows.map((room) => room.id);
  const occupancyRows =
    roomIds.length === 0
      ? []
      : await db
          .select({
            roomId: roomOccupancy.roomId,
            stayDate: roomOccupancy.stayDate,
            reservationId: roomOccupancy.reservationId,
            roomBlockId: roomOccupancy.roomBlockId,
            reference: reservations.reference,
            status: reservations.status,
            guestName: reservations.guestName,
            blockReason: roomBlocks.reason,
          })
          .from(roomOccupancy)
          .leftJoin(reservations, eq(reservations.id, roomOccupancy.reservationId))
          .leftJoin(roomBlocks, eq(roomBlocks.id, roomOccupancy.roomBlockId))
          .where(
            and(
              inArray(roomOccupancy.roomId, roomIds),
              gte(roomOccupancy.stayDate, startDate),
              lt(roomOccupancy.stayDate, endDate),
            ),
          );

  const occupancyByCell = new Map(
    occupancyRows.map((row) => [`${row.roomId}|${row.stayDate}`, row]),
  );

  return {
    startDate,
    endDate,
    days,
    dates,
    rooms: roomRows.map((room) => ({
      id: room.id,
      label: room.label,
      active: room.active,
      roomTypeId: room.roomTypeId,
      roomTypeName: room.roomTypeName,
      cells: dates.map((stayDate) => {
        const occupied = occupancyByCell.get(`${room.id}|${stayDate}`);
        if (!occupied) {
          return {
            stayDate,
            kind: room.active ? "available" : "inactive",
            reservationId: null,
            reference: null,
            guestName: null,
            label: null,
          };
        }
        if (occupied.roomBlockId) {
          return {
            stayDate,
            kind: "blocked" as const,
            reservationId: null,
            reference: null,
            guestName: null,
            label: occupied.blockReason ?? "Blocked",
          };
        }
        const kind: CalendarCellKind =
          occupied.status === "pending_payment"
            ? "held"
            : occupied.status === "confirmed"
              ? "booked"
              : occupied.status === "checked_in"
                ? "in_house"
                : occupied.status === "checked_out"
                  ? "stayed"
                  : "booked";
        return {
          stayDate,
          kind,
          reservationId: occupied.reservationId,
          reference: occupied.reference,
          guestName: occupied.guestName,
          label: occupied.status ?? kind,
        };
      }),
    })),
  };
}
