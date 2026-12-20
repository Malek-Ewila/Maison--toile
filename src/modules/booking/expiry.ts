import { and, asc, eq, isNotNull, lte } from "drizzle-orm";
import type { DbExecutor } from "@/db/executor";
import { reservations, roomOccupancy } from "@/db/schema";
import { writeAuditLog } from "./audit";

type PendingReservation = typeof reservations.$inferSelect;

/**
 * Release one already-locked expired pending reservation. The caller must hold
 * the reservation row lock so payment settlement and expiry cannot race.
 */
export async function expireLockedReservation(
  executor: DbExecutor,
  reservation: PendingReservation,
  at: Date,
): Promise<void> {
  await executor.delete(roomOccupancy).where(eq(roomOccupancy.reservationId, reservation.id));

  await executor
    .update(reservations)
    .set({ status: "expired", updatedAt: at })
    .where(and(eq(reservations.id, reservation.id), eq(reservations.status, "pending_payment")));

  await writeAuditLog(executor, {
    actor: { type: "system" },
    action: "reservation.expired",
    entityType: "reservation",
    entityId: reservation.id,
    reservationId: reservation.id,
    summary: "Unpaid hold expired and its room-nights were released.",
    metadata: {
      holdExpiresAt: reservation.holdExpiresAt?.toISOString() ?? null,
      reference: reservation.reference,
    },
    at,
  });
}

/**
 * Expire every pending online hold whose hold_expires_at <= now inside the
 * caller's transaction. Expiry is idempotent and releases occupancy in the same
 * transaction as the status change.
 */
export async function releaseExpiredHoldsInTransaction(
  executor: DbExecutor,
  at: Date,
): Promise<string[]> {
  const candidates = await executor
    .select({ id: reservations.id })
    .from(reservations)
    .where(
      and(
        eq(reservations.status, "pending_payment"),
        isNotNull(reservations.holdExpiresAt),
        lte(reservations.holdExpiresAt, at),
      ),
    )
    .orderBy(asc(reservations.id));

  const released: string[] = [];

  for (const candidate of candidates) {
    const [locked] = await executor
      .select()
      .from(reservations)
      .where(eq(reservations.id, candidate.id))
      .limit(1)
      .for("update");

    if (
      !locked ||
      locked.status !== "pending_payment" ||
      !locked.holdExpiresAt ||
      locked.holdExpiresAt.getTime() > at.getTime()
    ) {
      continue;
    }

    await expireLockedReservation(executor, locked, at);
    released.push(locked.id);
  }

  return released;
}
