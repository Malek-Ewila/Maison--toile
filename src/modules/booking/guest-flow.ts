import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  cancellationRequests,
  payments,
  reservationNights,
  reservations,
  rooms,
  roomTypes,
  type CancellationRequestStatus,
  type PaymentStatus,
  type RefundDecision,
  type ReservationStatus,
} from "@/db/schema";
import { RoomTypeNotFoundError } from "./errors";
import { releaseExpiredHolds, createBookingHold, type BookingHold } from "./holds";
import { isValidReservationReference, normalizeReservationReference } from "./reference";

/**
 * Guest-facing read layer and hold orchestration for Day 4.
 *
 * Every function here reads or delegates to the existing Day 2 kernel. Nothing
 * in this module caches or re-implements availability, pricing, expiry,
 * payment settlement or cancellation rules.
 */

export type GuestBookingNight = {
  stayDate: string;
  guestCount: number;
  baseRateMinor: number;
  discountMinor: number;
  netRateMinor: number;
  rateLabel: string | null;
  offerName: string | null;
};

export type GuestPaymentSummary = {
  status: PaymentStatus;
  amountMinor: number;
  failureReason: string | null;
  createdAt: Date;
  processedAt: Date | null;
};

export type GuestCancellationSummary = {
  status: CancellationRequestStatus;
  guestReason: string | null;
  createdAt: Date;
  reviewedAt: Date | null;
  staffReason: string | null;
  refundDecision: RefundDecision | null;
  refundAmountMinor: number | null;
  refundStatus: string | null;
};

export type GuestBookingView = {
  reservationId: string;
  reference: string;
  status: ReservationStatus;
  roomTypeId: string;
  roomTypeSlug: string;
  roomTypeName: string;
  roomLabel: string;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  guestCount: number;
  checkInDate: string;
  checkOutDate: string;
  specialRequests: string | null;
  currency: string;
  subtotalMinor: number;
  discountMinor: number;
  feesMinor: number;
  totalMinor: number;
  depositRatePercent: string;
  depositDueMinor: number;
  offerName: string | null;
  holdExpiresAt: Date | null;
  confirmedAt: Date | null;
  cancelledAt: Date | null;
  createdAt: Date;
  cancellationPolicyText: string;
  nights: GuestBookingNight[];
  latestPayment: GuestPaymentSummary | null;
  hasSubmittedCancellation: boolean;
  latestCancellation: GuestCancellationSummary | null;
};

async function fetchBookingRow(reference: string) {
  const [row] = await db
    .select({
      reservation: reservations,
      roomTypeName: roomTypes.name,
      roomTypeSlug: roomTypes.slug,
      roomLabel: rooms.label,
    })
    .from(reservations)
    .innerJoin(roomTypes, eq(roomTypes.id, reservations.roomTypeId))
    .innerJoin(rooms, eq(rooms.id, reservations.roomId))
    .where(eq(reservations.reference, reference))
    .limit(1);

  return row ?? null;
}

/**
 * Load the complete guest-facing booking snapshot by reference.
 *
 * A pending hold whose deadline has passed is lazily expired through the Day 2
 * sweeper before the view is returned, so the page and its actions observe the
 * same status and released occupancy as the kernel.
 */
export async function loadGuestBookingView(
  referenceInput: string,
  options: { now?: Date } = {},
): Promise<GuestBookingView | null> {
  const reference = normalizeReservationReference(referenceInput);
  if (!isValidReservationReference(reference)) {
    return null;
  }

  const now = options.now ?? new Date();
  let row = await fetchBookingRow(reference);
  if (!row) {
    return null;
  }

  if (
    row.reservation.status === "pending_payment" &&
    row.reservation.holdExpiresAt &&
    row.reservation.holdExpiresAt.getTime() <= now.getTime()
  ) {
    await releaseExpiredHolds({ now });
    row = await fetchBookingRow(reference);
    if (!row) {
      return null;
    }
  }

  const reservation = row.reservation;
  const [nightRows, paymentRows, cancellationRows] = await Promise.all([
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
      .where(eq(reservationNights.reservationId, reservation.id))
      .orderBy(asc(reservationNights.stayDate)),
    db
      .select({
        status: payments.status,
        amountMinor: payments.amountMinor,
        failureReason: payments.failureReason,
        createdAt: payments.createdAt,
        processedAt: payments.processedAt,
      })
      .from(payments)
      .where(eq(payments.reservationId, reservation.id))
      .orderBy(desc(payments.createdAt), desc(payments.id)),
    db
      .select({
        status: cancellationRequests.status,
        guestReason: cancellationRequests.guestReason,
        createdAt: cancellationRequests.createdAt,
        reviewedAt: cancellationRequests.reviewedAt,
        staffReason: cancellationRequests.staffReason,
        refundDecision: cancellationRequests.refundDecision,
        refundAmountMinor: cancellationRequests.refundAmountMinor,
        refundStatus: cancellationRequests.refundStatus,
      })
      .from(cancellationRequests)
      .where(eq(cancellationRequests.reservationId, reservation.id))
      .orderBy(desc(cancellationRequests.createdAt), desc(cancellationRequests.id)),
  ]);

  const latestPayment = paymentRows[0]
    ? {
        status: paymentRows[0].status,
        amountMinor: paymentRows[0].amountMinor,
        failureReason: paymentRows[0].failureReason,
        createdAt: paymentRows[0].createdAt,
        processedAt: paymentRows[0].processedAt,
      }
    : null;

  const latestCancellation = cancellationRows[0]
    ? {
        status: cancellationRows[0].status,
        guestReason: cancellationRows[0].guestReason,
        createdAt: cancellationRows[0].createdAt,
        reviewedAt: cancellationRows[0].reviewedAt,
        staffReason: cancellationRows[0].staffReason,
        refundDecision: cancellationRows[0].refundDecision,
        refundAmountMinor: cancellationRows[0].refundAmountMinor,
        refundStatus: cancellationRows[0].refundStatus,
      }
    : null;

  return {
    reservationId: reservation.id,
    reference: reservation.reference,
    status: reservation.status,
    roomTypeId: reservation.roomTypeId,
    roomTypeSlug: row.roomTypeSlug,
    roomTypeName: row.roomTypeName,
    roomLabel: row.roomLabel,
    guestName: reservation.guestName,
    guestEmail: reservation.guestEmail,
    guestPhone: reservation.guestPhone,
    guestCount: reservation.guestCount,
    checkInDate: reservation.checkInDate,
    checkOutDate: reservation.checkOutDate,
    specialRequests: reservation.specialRequests,
    currency: reservation.currency,
    subtotalMinor: reservation.subtotalMinor,
    discountMinor: reservation.discountMinor,
    feesMinor: reservation.feesMinor,
    totalMinor: reservation.totalMinor,
    depositRatePercent: reservation.depositRatePercent,
    depositDueMinor: reservation.depositDueMinor,
    offerName: reservation.offerName,
    holdExpiresAt: reservation.holdExpiresAt,
    confirmedAt: reservation.confirmedAt,
    cancelledAt: reservation.cancelledAt,
    createdAt: reservation.createdAt,
    cancellationPolicyText: reservation.cancellationPolicyText,
    nights: nightRows,
    latestPayment,
    hasSubmittedCancellation: cancellationRows.some((entry) => entry.status === "submitted"),
    latestCancellation,
  };
}

/**
 * Verify a guest by high-entropy reference plus the email used to book.
 * Returns only the identifiers needed to issue the signed guest-access cookie;
 * a mismatch in either field returns `null` with no distinction between them.
 */
export async function lookupGuestBookingByReferenceAndEmail(input: {
  reference: string;
  email: string;
}): Promise<{ reservationId: string; reference: string } | null> {
  const reference = normalizeReservationReference(input.reference);
  const email = input.email.trim().toLowerCase();
  if (!isValidReservationReference(reference) || !email) {
    return null;
  }

  const [row] = await db
    .select({ id: reservations.id, reference: reservations.reference })
    .from(reservations)
    .where(
      and(
        eq(reservations.reference, reference),
        sql`lower(${reservations.guestEmail}) = ${email}`,
      ),
    )
    .limit(1);

  return row ? { reservationId: row.id, reference: row.reference } : null;
}

export async function getActiveRoomTypeForBooking(slug: string): Promise<{
  id: string;
  slug: string;
  name: string;
  maxGuests: number;
} | null> {
  const trimmed = slug.trim();
  if (!trimmed || trimmed.length > 120) {
    return null;
  }
  const [row] = await db
    .select({
      id: roomTypes.id,
      slug: roomTypes.slug,
      name: roomTypes.name,
      maxGuests: roomTypes.maxGuests,
    })
    .from(roomTypes)
    .where(and(eq(roomTypes.slug, trimmed), eq(roomTypes.active, true)))
    .limit(1);
  return row ?? null;
}

export async function createGuestBookingHold(
  input: {
    roomSlug: string;
    checkInDate: string;
    checkOutDate: string;
    guestCount: number;
    guestName: string;
    guestEmail: string;
    guestPhone: string;
    specialRequests: string | null;
  },
  options: { now?: Date } = {},
): Promise<BookingHold> {
  const roomType = await getActiveRoomTypeForBooking(input.roomSlug);
  if (!roomType) {
    throw new RoomTypeNotFoundError("This room type is not available to book.");
  }

  return createBookingHold(
    {
      roomTypeId: roomType.id,
      checkInDate: input.checkInDate,
      checkOutDate: input.checkOutDate,
      guestCount: input.guestCount,
      guestName: input.guestName,
      guestEmail: input.guestEmail,
      guestPhone: input.guestPhone,
      specialRequests: input.specialRequests,
    },
    options,
  );
}
