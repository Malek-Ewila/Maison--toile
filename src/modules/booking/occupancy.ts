import { eq } from "drizzle-orm";
import type { DbExecutor } from "@/db/executor";
import { roomOccupancy, reservations } from "@/db/schema";
import { enumerateStayDates } from "./dates";

type ReservationOccupancyContext = {
  id: string;
  roomId: string;
  checkInDate: string;
  checkOutDate: string;
};

/**
 * Verify that the reservation still owns every one of its room-nights.
 * Used before confirmation so a payment can never confirm a reservation whose
 * occupancy has been released or stolen.
 */
export async function reservationOwnsAllNights(
  executor: DbExecutor,
  reservation: ReservationOccupancyContext,
  options: { lock?: boolean } = {},
): Promise<boolean> {
  const expectedNights = enumerateStayDates(reservation.checkInDate, reservation.checkOutDate);

  const baseQuery = executor
    .select({
      roomId: roomOccupancy.roomId,
      stayDate: roomOccupancy.stayDate,
      reservationId: roomOccupancy.reservationId,
    })
    .from(roomOccupancy)
    .where(eq(roomOccupancy.reservationId, reservation.id));

  const rows = options.lock ? await baseQuery.for("update") : await baseQuery;

  if (rows.length !== expectedNights.length) {
    return false;
  }

  const ownedDates = new Set<string>();
  for (const row of rows) {
    if (row.reservationId !== reservation.id || row.roomId !== reservation.roomId) {
      return false;
    }
    ownedDates.add(row.stayDate);
  }

  return expectedNights.every((date) => ownedDates.has(date));
}

export async function loadReservationForUpdate(executor: DbExecutor, reservationId: string) {
  const [reservation] = await executor
    .select()
    .from(reservations)
    .where(eq(reservations.id, reservationId))
    .limit(1)
    .for("update");
  return reservation ?? null;
}
