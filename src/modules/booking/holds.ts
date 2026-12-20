import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { reservationNights, reservations, roomOccupancy, rooms, roomTypes } from "@/db/schema";
import {
  assertStayRange,
  enumerateStayDates,
  hotelDateString,
  normalizeBookingTimestamp,
} from "./dates";
import {
  BookingError,
  BookingSettingsError,
  BookingValidationError,
  GuestCapacityError,
  RoomTypeNotFoundError,
  RoomUnavailableError,
} from "./errors";
import { releaseExpiredHoldsInTransaction } from "./expiry";
import { duplicateKeyTarget, isDuplicateKeyError } from "./mysql-errors";
import { generateReservationReference } from "./reference";
import { writeAuditLog } from "./audit";
import { getBookingSettings, getCancellationPolicy } from "@/modules/settings/service";
import { loadPricingDataset, priceStay, type StayQuote } from "@/modules/pricing/pricing";

const createHoldSchema = z.object({
  roomTypeId: z.string().trim().min(1).max(36),
  checkInDate: z.string().trim().min(1),
  checkOutDate: z.string().trim().min(1),
  guestCount: z.number().int().min(1),
  guestName: z.string().trim().min(1).max(200),
  guestEmail: z.string().trim().max(254).pipe(z.email()),
  guestPhone: z.string().trim().min(1).max(32),
  specialRequests: z.string().max(4000).nullable().optional(),
});

export type CreateBookingHoldInput = z.input<typeof createHoldSchema>;

export type BookingHold = {
  reservationId: string;
  reference: string;
  status: "pending_payment";
  roomId: string;
  roomLabel: string;
  roomTypeId: string;
  roomTypeName: string;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  guestCount: number;
  checkInDate: string;
  checkOutDate: string;
  holdExpiresAt: Date;
  createdAt: Date;
  depositDueMinor: number;
  totalMinor: number;
  quote: StayQuote;
};

function parseHoldInput(input: CreateBookingHoldInput) {
  const parsed = createHoldSchema.safeParse(input);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`)
      .join("; ");
    throw new BookingValidationError(`Invalid booking details: ${details}`);
  }
  return {
    ...parsed.data,
    guestEmail: parsed.data.guestEmail.toLowerCase(),
    specialRequests: parsed.data.specialRequests?.trim() || null,
  };
}

/**
 * Create an online reservation hold.
 *
 * - The hold lasts exactly `booking.holdMinutes` from the supplied clock
 *   (15 minutes under the approved settings).
 * - Room rows for the type are locked FOR UPDATE to serialise competing holds.
 * - room_occupancy's composite primary key remains the final integrity
 *   boundary; a conflicting night fails the transaction and rolls back the
 *   reservation.
 */
export async function createBookingHold(
  input: CreateBookingHoldInput,
  options: { now?: Date } = {},
): Promise<BookingHold> {
  const at = normalizeBookingTimestamp(options.now ?? new Date());
  const parsed = parseHoldInput(input);

  return db.transaction(async (tx) => {
    await releaseExpiredHoldsInTransaction(tx, at);

    const bookingSettings = await getBookingSettings(tx);
    if (!bookingSettings.autoConfirmOnline) {
      throw new BookingSettingsError(
        "Automatic online confirmation is disabled; this build only supports the approved auto-confirm flow.",
      );
    }
    const cancellationPolicy = await getCancellationPolicy(tx);

    const [roomType] = await tx
      .select({
        id: roomTypes.id,
        name: roomTypes.name,
        maxGuests: roomTypes.maxGuests,
        active: roomTypes.active,
      })
      .from(roomTypes)
      .where(and(eq(roomTypes.id, parsed.roomTypeId), eq(roomTypes.active, true)))
      .limit(1);

    if (!roomType) {
      throw new RoomTypeNotFoundError();
    }

    if (parsed.guestCount > roomType.maxGuests) {
      throw new GuestCapacityError(
        `${roomType.name} accommodates at most ${roomType.maxGuests} guest(s).`,
      );
    }

    assertStayRange(parsed.checkInDate, parsed.checkOutDate);
    const today = hotelDateString(at, bookingSettings.hotelTimezone);
    if (parsed.checkInDate < today) {
      throw new BookingValidationError("Check-in date cannot be in the past.");
    }

    const stayDates = enumerateStayDates(parsed.checkInDate, parsed.checkOutDate);

    const candidateRooms = await tx
      .select({ id: rooms.id, label: rooms.label })
      .from(rooms)
      .where(and(eq(rooms.roomTypeId, roomType.id), eq(rooms.active, true)))
      .orderBy(asc(rooms.label), asc(rooms.id))
      .for("update");

    if (candidateRooms.length === 0) {
      throw new RoomUnavailableError();
    }

    const dataset = await loadPricingDataset(tx, roomType.id);
    const quote = priceStay(dataset, {
      guestCount: parsed.guestCount,
      checkInDate: parsed.checkInDate,
      checkOutDate: parsed.checkOutDate,
      bookingSettings,
    });

    const candidateIds = candidateRooms.map((room) => room.id);
    const occupiedRows = await tx
      .select({ roomId: roomOccupancy.roomId, stayDate: roomOccupancy.stayDate })
      .from(roomOccupancy)
      .where(
        and(
          inArray(roomOccupancy.roomId, candidateIds),
          inArray(roomOccupancy.stayDate, stayDates),
        ),
      )
      .for("update");

    const occupiedRoomIds = new Set(occupiedRows.map((row) => row.roomId));
    const chosenRoom = candidateRooms.find((room) => !occupiedRoomIds.has(room.id));
    if (!chosenRoom) {
      throw new RoomUnavailableError();
    }

    const holdExpiresAt = new Date(at.getTime() + bookingSettings.holdMinutes * 60_000);
    const reservationId = crypto.randomUUID();
    let reference = "";
    let reservationInserted = false;

    for (let attempt = 0; attempt < 5 && !reservationInserted; attempt += 1) {
      reference = generateReservationReference();
      try {
        await tx.insert(reservations).values({
          id: reservationId,
          reference,
          roomId: chosenRoom.id,
          roomTypeId: roomType.id,
          guestName: parsed.guestName,
          guestEmail: parsed.guestEmail,
          guestPhone: parsed.guestPhone,
          guestCount: parsed.guestCount,
          checkInDate: parsed.checkInDate,
          checkOutDate: parsed.checkOutDate,
          status: "pending_payment",
          source: "online",
          currency: quote.currency,
          subtotalMinor: quote.subtotalMinor,
          discountMinor: quote.discountMinor,
          feesMinor: quote.feesMinor,
          totalMinor: quote.totalMinor,
          depositRatePercent: quote.depositRatePercent,
          depositDueMinor: quote.depositDueMinor,
          offerId: quote.appliedOffer?.id ?? null,
          offerName: quote.appliedOffer?.name ?? null,
          holdExpiresAt,
          cancellationPolicyText: cancellationPolicy.notice,
          specialRequests: parsed.specialRequests,
          createdAt: at,
          updatedAt: at,
        });
        reservationInserted = true;
      } catch (error) {
        if (!isDuplicateKeyError(error)) {
          throw error;
        }
        const target = duplicateKeyTarget(error);
        if (target && !target.includes("reference")) {
          throw error;
        }
      }
    }

    if (!reservationInserted) {
      throw new BookingError(
        "REFERENCE_GENERATION_FAILED",
        "Could not allocate a unique reservation reference.",
      );
    }

    await tx.insert(reservationNights).values(
      quote.nights.map((night) => ({
        reservationId,
        stayDate: night.stayDate,
        guestCount: night.guestCount,
        baseRateMinor: night.baseRateMinor,
        discountMinor: night.discountMinor,
        netRateMinor: night.netRateMinor,
        rateRuleId: night.rateRuleId,
        rateLabel: night.rateLabel,
        offerId: night.offerId,
        offerName: night.offerName,
        createdAt: at,
      })),
    );

    try {
      await tx.insert(roomOccupancy).values(
        stayDates.map((stayDate) => ({
          roomId: chosenRoom.id,
          stayDate,
          reservationId,
          createdAt: at,
        })),
      );
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new RoomUnavailableError(
          "That room-night was just taken by another booking. Please try again.",
        );
      }
      throw error;
    }

    await writeAuditLog(tx, {
      actor: { type: "guest" },
      action: "reservation.hold_created",
      entityType: "reservation",
      entityId: reservationId,
      reservationId,
      summary: `Online hold created for ${quote.roomTypeName} until ${holdExpiresAt.toISOString()}.`,
      metadata: {
        reference,
        roomId: chosenRoom.id,
        totalMinor: quote.totalMinor,
        depositDueMinor: quote.depositDueMinor,
        holdExpiresAt: holdExpiresAt.toISOString(),
      },
      at,
    });

    return {
      reservationId,
      reference,
      status: "pending_payment",
      roomId: chosenRoom.id,
      roomLabel: chosenRoom.label,
      roomTypeId: roomType.id,
      roomTypeName: roomType.name,
      guestName: parsed.guestName,
      guestEmail: parsed.guestEmail,
      guestPhone: parsed.guestPhone,
      guestCount: parsed.guestCount,
      checkInDate: parsed.checkInDate,
      checkOutDate: parsed.checkOutDate,
      holdExpiresAt,
      createdAt: at,
      depositDueMinor: quote.depositDueMinor,
      totalMinor: quote.totalMinor,
      quote,
    };
  });
}

/**
 * Lazily release all expired pending holds. This is invoked by availability
 * searches and hold creation, so an expired hold never blocks a room even if
 * no background scheduler has run.
 */
export async function releaseExpiredHolds(
  options: { now?: Date } = {},
): Promise<{ releasedReservationIds: string[] }> {
  const at = normalizeBookingTimestamp(options.now ?? new Date());
  const releasedReservationIds = await db.transaction((tx) =>
    releaseExpiredHoldsInTransaction(tx, at),
  );
  return { releasedReservationIds };
}
