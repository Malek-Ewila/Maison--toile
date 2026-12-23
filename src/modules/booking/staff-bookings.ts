import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  reservationNights,
  reservations,
  roomOccupancy,
  rooms,
  roomTypes,
} from "@/db/schema";
import { getBookingSettings, getCancellationPolicy } from "@/modules/settings/service";
import { loadPricingDataset, priceStay } from "@/modules/pricing/pricing";
import { assertActiveStaff } from "@/modules/staff/authorization";
import { writeAuditLog } from "./audit";
import {
  assertStayRange,
  enumerateStayDates,
  hotelDateString,
  normalizeBookingTimestamp,
} from "./dates";
import {
  BookingError,
  BookingValidationError,
  GuestCapacityError,
  InvalidReservationTransitionError,
  ReservationNotModifiableError,
  ReservationNotFoundError,
  RoomTypeNotFoundError,
  RoomUnavailableError,
} from "./errors";
import { releaseExpiredHoldsInTransaction } from "./expiry";
import { generateReservationReference } from "./reference";
import { duplicateKeyTarget, isDuplicateKeyError } from "./mysql-errors";
import { loadReservationForUpdate, reservationOwnsAllNights } from "./occupancy";

const optionalEmailSchema = z
  .string()
  .trim()
  .max(254, "Email must be 254 characters or fewer.")
  .transform((value) => value.toLowerCase())
  .refine((value) => value === "" || z.email().safeParse(value).success, {
    message: "Enter a valid email address or leave it blank.",
  });

const guestDetailsSchema = z.object({
  guestName: z.string().trim().min(1, "Enter the lead guest's full name.").max(200),
  guestEmail: optionalEmailSchema.optional().default(""),
  guestPhone: z
    .string()
    .trim()
    .min(5, "Enter a phone number.")
    .max(32)
    .regex(/^[+\d][\d\s().-]{4,31}$/, "Enter a valid phone number."),
  specialRequests: z
    .string()
    .max(4000, "Special requests must be 4000 characters or fewer.")
    .nullable()
    .optional(),
});

const phoneBookingSchema = guestDetailsSchema.extend({
  actorUserId: z.string().trim().min(1).max(64),
  roomTypeId: z.string().trim().min(1).max(36),
  roomId: z.string().trim().min(1).max(36).nullable().optional(),
  checkInDate: z.string().trim().min(1),
  checkOutDate: z.string().trim().min(1),
  guestCount: z.number().int().min(1),
});

const modifyReservationSchema = phoneBookingSchema.extend({
  reservationId: z.string().trim().min(1).max(36),
});

export type CreatePhoneBookingInput = z.input<typeof phoneBookingSchema>;

export type StaffBookingResult = {
  reservationId: string;
  reference: string;
  status: "pending_payment" | "confirmed";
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
  subtotalMinor: number;
  discountMinor: number;
  feesMinor: number;
  totalMinor: number;
  depositDueMinor: number;
  confirmedAt: Date;
};

export type ModifyReservationInput = z.input<typeof modifyReservationSchema>;

export type ModifyReservationResult = StaffBookingResult & {
  previousRoomId: string;
  previousCheckInDate: string;
  previousCheckOutDate: string;
};

function parseInput<T extends z.ZodType>(
  schema: T,
  input: unknown,
): z.output<T> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`)
      .join("; ");
    throw new BookingValidationError(`Invalid reservation details: ${details}`);
  }
  return parsed.data;
}

function normalizedGuest(
  parsed: z.output<typeof guestDetailsSchema>,
): {
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  specialRequests: string | null;
} {
  return {
    guestName: parsed.guestName,
    guestEmail: parsed.guestEmail,
    guestPhone: parsed.guestPhone,
    specialRequests: parsed.specialRequests?.trim() || null,
  };
}

/**
 * Create a staff-confirmed phone booking. Uses the same pricing dataset,
 * capacity rules, room row locks, occupancy primary key and snapshots as
 * online holds; no online payment or deposit collection is performed.
 */
export async function createPhoneBooking(
  input: CreatePhoneBookingInput,
  options: { now?: Date } = {},
): Promise<StaffBookingResult> {
  const parsed = parseInput(phoneBookingSchema, input);
  const at = normalizeBookingTimestamp(options.now ?? new Date());
  const guest = normalizedGuest(parsed);

  return db.transaction(async (tx) => {
    const actor = await assertActiveStaff(tx, parsed.actorUserId);
    await releaseExpiredHoldsInTransaction(tx, at);

    const bookingSettings = await getBookingSettings(tx);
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

    const quote = priceStay(await loadPricingDataset(tx, roomType.id), {
      guestCount: parsed.guestCount,
      checkInDate: parsed.checkInDate,
      checkOutDate: parsed.checkOutDate,
      bookingSettings,
    });

    const candidateIds = candidateRooms.map((room) => room.id);
    const occupiedRows = await tx
      .select({ roomId: roomOccupancy.roomId })
      .from(roomOccupancy)
      .where(
        and(
          inArray(roomOccupancy.roomId, candidateIds),
          inArray(roomOccupancy.stayDate, stayDates),
        ),
      )
      .for("update");
    const occupiedRoomIds = new Set(occupiedRows.map((row) => row.roomId));

    let chosenRoom: { id: string; label: string } | undefined;
    if (parsed.roomId) {
      const requested = candidateRooms.find((room) => room.id === parsed.roomId);
      if (!requested) {
        throw new RoomUnavailableError(
          "The selected room does not belong to this room type or is inactive.",
        );
      }
      if (occupiedRoomIds.has(requested.id)) {
        throw new RoomUnavailableError(
          `Room ${requested.label} is not available for all selected nights.`,
        );
      }
      chosenRoom = requested;
    } else {
      chosenRoom = candidateRooms.find((room) => !occupiedRoomIds.has(room.id));
    }

    if (!chosenRoom) {
      throw new RoomUnavailableError();
    }

    const reservationId = crypto.randomUUID();
    let reference = "";
    let inserted = false;
    for (let attempt = 0; attempt < 5 && !inserted; attempt += 1) {
      reference = generateReservationReference();
      try {
        await tx.insert(reservations).values({
          id: reservationId,
          reference,
          roomId: chosenRoom.id,
          roomTypeId: roomType.id,
          guestName: guest.guestName,
          guestEmail: guest.guestEmail,
          guestPhone: guest.guestPhone,
          guestCount: parsed.guestCount,
          checkInDate: parsed.checkInDate,
          checkOutDate: parsed.checkOutDate,
          status: "confirmed",
          source: "phone",
          currency: quote.currency,
          subtotalMinor: quote.subtotalMinor,
          discountMinor: quote.discountMinor,
          feesMinor: quote.feesMinor,
          totalMinor: quote.totalMinor,
          depositRatePercent: quote.depositRatePercent,
          depositDueMinor: quote.depositDueMinor,
          offerId: quote.appliedOffer?.id ?? null,
          offerName: quote.appliedOffer?.name ?? null,
          holdExpiresAt: null,
          confirmedAt: at,
          cancellationPolicyText: cancellationPolicy.notice,
          specialRequests: guest.specialRequests,
          createdByUserId: actor.id,
          updatedByUserId: actor.id,
          createdAt: at,
          updatedAt: at,
        });
        inserted = true;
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

    if (!inserted) {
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
          "That room-night was just taken by another booking. Please choose another room.",
        );
      }
      throw error;
    }

    await writeAuditLog(tx, {
      actor: { type: "staff", userId: actor.id },
      action: "reservation.phone_created",
      entityType: "reservation",
      entityId: reservationId,
      reservationId,
      summary: `Phone booking ${reference} created and confirmed by ${actor.name}; no online deposit collected.`,
      metadata: {
        reference,
        roomId: chosenRoom.id,
        roomTypeId: roomType.id,
        checkInDate: parsed.checkInDate,
        checkOutDate: parsed.checkOutDate,
        guestCount: parsed.guestCount,
        totalMinor: quote.totalMinor,
        depositDueMinor: quote.depositDueMinor,
        source: "phone",
      },
      at,
    });

    return {
      reservationId,
      reference,
      status: "confirmed",
      roomId: chosenRoom.id,
      roomLabel: chosenRoom.label,
      roomTypeId: roomType.id,
      roomTypeName: roomType.name,
      guestName: guest.guestName,
      guestEmail: guest.guestEmail,
      guestPhone: guest.guestPhone,
      guestCount: parsed.guestCount,
      checkInDate: parsed.checkInDate,
      checkOutDate: parsed.checkOutDate,
      subtotalMinor: quote.subtotalMinor,
      discountMinor: quote.discountMinor,
      feesMinor: quote.feesMinor,
      totalMinor: quote.totalMinor,
      depositDueMinor: quote.depositDueMinor,
      confirmedAt: at,
    };
  });
}

/**
 * Modify a pending or confirmed reservation before check-in. Re-prices from
 * the current dataset, replaces every night snapshot and atomically swaps the
 * room-night occupancy rows while preserving payments, status and any hold
 * deadline. The original reservation is left untouched if anything fails.
 */
export async function modifyReservation(
  input: ModifyReservationInput,
  options: { now?: Date } = {},
): Promise<ModifyReservationResult> {
  const parsed = parseInput(modifyReservationSchema, input);
  const at = normalizeBookingTimestamp(options.now ?? new Date());
  const guest = normalizedGuest(parsed);

  return db.transaction(async (tx) => {
    const actor = await assertActiveStaff(tx, parsed.actorUserId);
    await releaseExpiredHoldsInTransaction(tx, at);

    const reservation = await loadReservationForUpdate(tx, parsed.reservationId);
    if (!reservation) {
      throw new ReservationNotFoundError();
    }
    if (reservation.status !== "pending_payment" && reservation.status !== "confirmed") {
      throw new ReservationNotModifiableError();
    }

    const bookingSettings = await getBookingSettings(tx);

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
      .orderBy(asc(rooms.label), asc(rooms.id));

    if (candidateRooms.length === 0) {
      throw new RoomUnavailableError();
    }

    // Lock all rooms involved in the old and new stay in a stable id order.
    const roomIdsToLock = Array.from(
      new Set([reservation.roomId, ...candidateRooms.map((room) => room.id)]),
    ).sort();
    await tx
      .select({ id: rooms.id })
      .from(rooms)
      .where(inArray(rooms.id, roomIdsToLock))
      .orderBy(asc(rooms.id))
      .for("update");

    const quote = priceStay(await loadPricingDataset(tx, roomType.id), {
      guestCount: parsed.guestCount,
      checkInDate: parsed.checkInDate,
      checkOutDate: parsed.checkOutDate,
      bookingSettings,
    });

    const candidateIds = candidateRooms.map((room) => room.id);
    const occupiedRows = await tx
      .select({
        roomId: roomOccupancy.roomId,
        reservationId: roomOccupancy.reservationId,
      })
      .from(roomOccupancy)
      .where(
        and(
          inArray(roomOccupancy.roomId, candidateIds),
          inArray(roomOccupancy.stayDate, stayDates),
        ),
      )
      .for("update");
    const occupiedRoomIds = new Set(
      occupiedRows
        .filter((row) => row.reservationId !== reservation.id)
        .map((row) => row.roomId),
    );

    let chosenRoom: { id: string; label: string } | undefined;
    if (parsed.roomId) {
      const requested = candidateRooms.find((room) => room.id === parsed.roomId);
      if (!requested) {
        throw new RoomUnavailableError(
          "The selected room does not belong to this room type or is inactive.",
        );
      }
      if (occupiedRoomIds.has(requested.id)) {
        throw new RoomUnavailableError(
          `Room ${requested.label} is not available for all selected nights.`,
        );
      }
      chosenRoom = requested;
    } else {
      const current = candidateRooms.find(
        (room) => room.id === reservation.roomId && !occupiedRoomIds.has(room.id),
      );
      chosenRoom =
        current ?? candidateRooms.find((room) => !occupiedRoomIds.has(room.id));
    }

    if (!chosenRoom) {
      throw new RoomUnavailableError();
    }

    const previous = {
      roomId: reservation.roomId,
      checkInDate: reservation.checkInDate,
      checkOutDate: reservation.checkOutDate,
      guestCount: reservation.guestCount,
      totalMinor: reservation.totalMinor,
      offerName: reservation.offerName,
    };

    await tx
      .delete(roomOccupancy)
      .where(eq(roomOccupancy.reservationId, reservation.id));
    await tx
      .delete(reservationNights)
      .where(eq(reservationNights.reservationId, reservation.id));

    await tx.insert(reservationNights).values(
      quote.nights.map((night) => ({
        reservationId: reservation.id,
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
          reservationId: reservation.id,
          createdAt: at,
        })),
      );
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new RoomUnavailableError(
          "That room-night was just taken by another booking. Please choose another room.",
        );
      }
      throw error;
    }

    await tx
      .update(reservations)
      .set({
        roomId: chosenRoom.id,
        roomTypeId: roomType.id,
        guestName: guest.guestName,
        guestEmail: guest.guestEmail,
        guestPhone: guest.guestPhone,
        guestCount: parsed.guestCount,
        checkInDate: parsed.checkInDate,
        checkOutDate: parsed.checkOutDate,
        currency: quote.currency,
        subtotalMinor: quote.subtotalMinor,
        discountMinor: quote.discountMinor,
        feesMinor: quote.feesMinor,
        totalMinor: quote.totalMinor,
        depositRatePercent: quote.depositRatePercent,
        depositDueMinor: quote.depositDueMinor,
        offerId: quote.appliedOffer?.id ?? null,
        offerName: quote.appliedOffer?.name ?? null,
        specialRequests: guest.specialRequests,
        updatedByUserId: actor.id,
        updatedAt: at,
      })
      .where(eq(reservations.id, reservation.id));

    await writeAuditLog(tx, {
      actor: { type: "staff", userId: actor.id },
      action: "reservation.modified",
      entityType: "reservation",
      entityId: reservation.id,
      reservationId: reservation.id,
      summary: `Reservation ${reservation.reference} modified by ${actor.name}; repriced and room-night occupancy replaced atomically.`,
      metadata: {
        reference: reservation.reference,
        before: previous,
        after: {
          roomId: chosenRoom.id,
          checkInDate: parsed.checkInDate,
          checkOutDate: parsed.checkOutDate,
          guestCount: parsed.guestCount,
          totalMinor: quote.totalMinor,
          offerName: quote.appliedOffer?.name ?? null,
        },
      },
      at,
    });

    return {
      reservationId: reservation.id,
      reference: reservation.reference,
      status: reservation.status,
      roomId: chosenRoom.id,
      roomLabel: chosenRoom.label,
      roomTypeId: roomType.id,
      roomTypeName: roomType.name,
      guestName: guest.guestName,
      guestEmail: guest.guestEmail,
      guestPhone: guest.guestPhone,
      guestCount: parsed.guestCount,
      checkInDate: parsed.checkInDate,
      checkOutDate: parsed.checkOutDate,
      subtotalMinor: quote.subtotalMinor,
      discountMinor: quote.discountMinor,
      feesMinor: quote.feesMinor,
      totalMinor: quote.totalMinor,
      depositDueMinor: quote.depositDueMinor,
      confirmedAt: reservation.confirmedAt ?? at,
      previousRoomId: previous.roomId,
      previousCheckInDate: previous.checkInDate,
      previousCheckOutDate: previous.checkOutDate,
    };
  });
}

export type ReservationTransitionResult = {
  reservationId: string;
  reference: string;
  status: "checked_in" | "checked_out";
  at: Date;
};

/**
 * Check in a confirmed reservation. The room-night occupancy rows stay in
 * place (including future nights) so the check-in/out lifecycle never releases
 * occupancy accidentally.
 */
export async function checkInReservation(
  input: { reservationId: string; actorUserId: string },
  options: { now?: Date } = {},
): Promise<ReservationTransitionResult> {
  const reservationId = input.reservationId?.trim();
  if (!reservationId || reservationId.length > 36) {
    throw new BookingValidationError("A valid reservation id is required.");
  }
  const at = normalizeBookingTimestamp(options.now ?? new Date());

  return db.transaction(async (tx) => {
    const actor = await assertActiveStaff(tx, input.actorUserId);
    const reservation = await loadReservationForUpdate(tx, reservationId);
    if (!reservation) {
      throw new ReservationNotFoundError();
    }
    if (reservation.status !== "confirmed") {
      throw new InvalidReservationTransitionError(
        `Only confirmed reservations can be checked in (current status: ${reservation.status}).`,
      );
    }
    const ownsAllNights = await reservationOwnsAllNights(tx, reservation, { lock: true });
    if (!ownsAllNights) {
      throw new InvalidReservationTransitionError(
        "The reservation no longer owns every room-night and cannot be checked in.",
      );
    }

    await tx
      .update(reservations)
      .set({
        status: "checked_in",
        checkedInAt: at,
        updatedByUserId: actor.id,
        updatedAt: at,
      })
      .where(eq(reservations.id, reservation.id));

    await writeAuditLog(tx, {
      actor: { type: "staff", userId: actor.id },
      action: "reservation.checked_in",
      entityType: "reservation",
      entityId: reservation.id,
      reservationId: reservation.id,
      summary: `Reservation ${reservation.reference} checked in by ${actor.name}.`,
      metadata: { reference: reservation.reference, checkInDate: reservation.checkInDate },
      at,
    });

    return {
      reservationId: reservation.id,
      reference: reservation.reference,
      status: "checked_in",
      at,
    };
  });
}

/**
 * Check out an in-house reservation. Occupancy rows are retained (no future
 * nights are released) and payment/cancellation records remain untouched.
 */
export async function checkOutReservation(
  input: { reservationId: string; actorUserId: string },
  options: { now?: Date } = {},
): Promise<ReservationTransitionResult> {
  const reservationId = input.reservationId?.trim();
  if (!reservationId || reservationId.length > 36) {
    throw new BookingValidationError("A valid reservation id is required.");
  }
  const at = normalizeBookingTimestamp(options.now ?? new Date());

  return db.transaction(async (tx) => {
    const actor = await assertActiveStaff(tx, input.actorUserId);
    const reservation = await loadReservationForUpdate(tx, reservationId);
    if (!reservation) {
      throw new ReservationNotFoundError();
    }
    if (reservation.status !== "checked_in") {
      throw new InvalidReservationTransitionError(
        `Only checked-in reservations can be checked out (current status: ${reservation.status}).`,
      );
    }

    await tx
      .update(reservations)
      .set({
        status: "checked_out",
        checkedOutAt: at,
        updatedByUserId: actor.id,
        updatedAt: at,
      })
      .where(eq(reservations.id, reservation.id));

    await writeAuditLog(tx, {
      actor: { type: "staff", userId: actor.id },
      action: "reservation.checked_out",
      entityType: "reservation",
      entityId: reservation.id,
      reservationId: reservation.id,
      summary: `Reservation ${reservation.reference} checked out by ${actor.name}; existing room-night records preserved.`,
      metadata: { reference: reservation.reference, checkOutDate: reservation.checkOutDate },
      at,
    });

    return {
      reservationId: reservation.id,
      reference: reservation.reference,
      status: "checked_out",
      at,
    };
  });
}
