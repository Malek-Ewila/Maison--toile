import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { roomOccupancy, rooms, roomTypes } from "@/db/schema";
import { assertStayRange, enumerateStayDates, hotelDateString, normalizeBookingTimestamp } from "./dates";
import { BookingValidationError } from "./errors";
import { releaseExpiredHoldsInTransaction } from "./expiry";
import { getBookingSettings } from "@/modules/settings/service";
import { loadPricingDataset, priceStay, type StayQuote } from "@/modules/pricing/pricing";

export type SearchAvailabilityInput = {
  checkInDate: string;
  checkOutDate: string;
  guestCount: number;
};

export type AvailableRoomType = {
  roomType: {
    id: string;
    slug: string;
    name: string;
    description: string;
    maxGuests: number;
    amenities: string[];
  };
  availableRoomCount: number;
  availableRooms: Array<{ id: string; label: string }>;
  quote: StayQuote;
};

export type AvailabilitySearchResult = {
  checkInDate: string;
  checkOutDate: string;
  guestCount: number;
  nightCount: number;
  roomTypes: AvailableRoomType[];
};

/**
 * Live availability for a stay. Expired holds are released in the same
 * transaction before availability is computed; actual booking creation still
 * re-checks occupancy under row locks and the room_occupancy primary key.
 */
export async function searchAvailability(
  input: SearchAvailabilityInput,
  options: { now?: Date } = {},
): Promise<AvailabilitySearchResult> {
  if (!Number.isInteger(input.guestCount) || input.guestCount < 1) {
    throw new BookingValidationError("Guest count must be at least 1.");
  }

  assertStayRange(input.checkInDate, input.checkOutDate);
  const stayDates = enumerateStayDates(input.checkInDate, input.checkOutDate);
  const at = normalizeBookingTimestamp(options.now ?? new Date());

  return db.transaction(async (tx) => {
    const bookingSettings = await getBookingSettings(tx);
    const today = hotelDateString(at, bookingSettings.hotelTimezone);
    if (input.checkInDate < today) {
      throw new BookingValidationError("Check-in date cannot be in the past.");
    }

    await releaseExpiredHoldsInTransaction(tx, at);

    const typeRows = await tx
      .select({
        id: roomTypes.id,
        slug: roomTypes.slug,
        name: roomTypes.name,
        description: roomTypes.description,
        maxGuests: roomTypes.maxGuests,
        amenities: roomTypes.amenities,
      })
      .from(roomTypes)
      .where(eq(roomTypes.active, true))
      .orderBy(asc(roomTypes.sortOrder), asc(roomTypes.name));

    const eligibleTypes = typeRows.filter((type) => type.maxGuests >= input.guestCount);
    if (eligibleTypes.length === 0) {
      return {
        checkInDate: input.checkInDate,
        checkOutDate: input.checkOutDate,
        guestCount: input.guestCount,
        nightCount: stayDates.length,
        roomTypes: [],
      };
    }

    const typeIds = eligibleTypes.map((type) => type.id);
    const roomRows = await tx
      .select({ id: rooms.id, label: rooms.label, roomTypeId: rooms.roomTypeId })
      .from(rooms)
      .where(and(inArray(rooms.roomTypeId, typeIds), eq(rooms.active, true)))
      .orderBy(asc(rooms.label), asc(rooms.id));

    const roomIds = roomRows.map((room) => room.id);
    const occupiedRoomIds = new Set<string>();
    if (roomIds.length > 0) {
      const occupied = await tx
        .select({ roomId: roomOccupancy.roomId })
        .from(roomOccupancy)
        .where(
          and(
            inArray(roomOccupancy.roomId, roomIds),
            inArray(roomOccupancy.stayDate, stayDates),
          ),
        );
      for (const row of occupied) {
        occupiedRoomIds.add(row.roomId);
      }
    }

    const results: AvailableRoomType[] = [];
    for (const type of eligibleTypes) {
      const availableRooms = roomRows
        .filter((room) => room.roomTypeId === type.id && !occupiedRoomIds.has(room.id))
        .map((room) => ({ id: room.id, label: room.label }));

      const dataset = await loadPricingDataset(tx, type.id);
      const quote = priceStay(dataset, {
        guestCount: input.guestCount,
        checkInDate: input.checkInDate,
        checkOutDate: input.checkOutDate,
        bookingSettings,
      });

      results.push({
        roomType: type,
        availableRoomCount: availableRooms.length,
        availableRooms,
        quote,
      });
    }

    return {
      checkInDate: input.checkInDate,
      checkOutDate: input.checkOutDate,
      guestCount: input.guestCount,
      nightCount: stayDates.length,
      roomTypes: results,
    };
  });
}
