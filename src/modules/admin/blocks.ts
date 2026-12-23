import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  roomBlocks,
  roomOccupancy,
  rooms,
} from "@/db/schema";
import { writeAuditLog } from "@/modules/booking/audit";
import {
  assertStayRange,
  enumerateStayDates,
  normalizeBookingTimestamp,
} from "@/modules/booking/dates";
import {
  BookingValidationError,
  RoomBlockConflictError,
  RoomBlockNotFoundError,
  RoomNotFoundError,
} from "@/modules/booking/errors";
import { isDuplicateKeyError } from "@/modules/booking/mysql-errors";
import { assertActiveAdmin } from "@/modules/staff/authorization";

export type CreateRoomBlockInput = {
  actorUserId: string;
  roomId: string;
  startDate: string;
  endDate: string;
  reason: string;
};

export type RoomBlockResult = {
  blockId: string;
  roomId: string;
  roomLabel: string;
  startDate: string;
  endDate: string;
  reason: string;
  nights: number;
};

/**
 * Close a physical room for [startDate, endDate) by materialising block-owned
 * room_occupancy rows. Any existing reservation or block on those nights is a
 * conflict and is left completely untouched; a block can never steal or cancel
 * a reservation night.
 */
export async function createRoomBlock(
  input: CreateRoomBlockInput,
  options: { now?: Date } = {},
): Promise<RoomBlockResult> {
  const at = normalizeBookingTimestamp(options.now ?? new Date());
  const reason = input.reason?.trim();
  if (!reason || reason.length > 255) {
    throw new BookingValidationError("Block reason is required (up to 255 characters).");
  }
  assertStayRange(input.startDate, input.endDate);
  const stayDates = enumerateStayDates(input.startDate, input.endDate);

  return db.transaction(async (tx) => {
    const actor = await assertActiveAdmin(tx, input.actorUserId);
    const [room] = await tx
      .select({ id: rooms.id, label: rooms.label, active: rooms.active })
      .from(rooms)
      .where(eq(rooms.id, input.roomId))
      .limit(1)
      .for("update");
    if (!room) {
      throw new RoomNotFoundError();
    }

    const occupied = await tx
      .select({
        stayDate: roomOccupancy.stayDate,
        reservationId: roomOccupancy.reservationId,
        roomBlockId: roomOccupancy.roomBlockId,
      })
      .from(roomOccupancy)
      .where(
        and(
          eq(roomOccupancy.roomId, room.id),
          inArray(roomOccupancy.stayDate, stayDates),
        ),
      )
      .for("update");

    if (occupied.length > 0) {
      const nights = occupied
        .map((row) => row.stayDate)
        .sort()
        .slice(0, 5)
        .join(", ");
      throw new RoomBlockConflictError(
        `Room ${room.label} already has ${occupied.length > 1 ? "reservations or blocks" : "a reservation or block"} on ${nights}${occupied.length > 5 ? "…" : ""}. Release or move those nights first.`,
      );
    }

    const blockId = crypto.randomUUID();
    await tx.insert(roomBlocks).values({
      id: blockId,
      roomId: room.id,
      startDate: input.startDate,
      endDate: input.endDate,
      reason,
      createdByUserId: actor.id,
      createdAt: at,
      updatedAt: at,
    });

    try {
      await tx.insert(roomOccupancy).values(
        stayDates.map((stayDate) => ({
          roomId: room.id,
          stayDate,
          reservationId: null,
          roomBlockId: blockId,
          createdAt: at,
        })),
      );
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new RoomBlockConflictError(
          "One or more selected nights were just occupied by another booking or block.",
        );
      }
      throw error;
    }

    await writeAuditLog(tx, {
      actor: { type: "staff", userId: actor.id },
      action: "room_block.created",
      entityType: "room_block",
      entityId: blockId,
      summary: `Room ${room.label} blocked for ${stayDates.length} night(s) by ${actor.name}: ${reason}.`,
      metadata: {
        roomId: room.id,
        roomLabel: room.label,
        startDate: input.startDate,
        endDate: input.endDate,
        nights: stayDates.length,
        reason,
      },
      at,
    });

    return {
      blockId,
      roomId: room.id,
      roomLabel: room.label,
      startDate: input.startDate,
      endDate: input.endDate,
      reason,
      nights: stayDates.length,
    };
  });
}

/** Release a block and its block-owned nights only; reservation nights stay intact. */
export async function releaseRoomBlock(
  input: { actorUserId: string; blockId: string },
  options: { now?: Date } = {},
): Promise<{ blockId: string; roomId: string; roomLabel: string; releasedNights: number }> {
  const at = normalizeBookingTimestamp(options.now ?? new Date());

  return db.transaction(async (tx) => {
    const actor = await assertActiveAdmin(tx, input.actorUserId);
    const [block] = await tx
      .select({
        id: roomBlocks.id,
        roomId: roomBlocks.roomId,
        startDate: roomBlocks.startDate,
        endDate: roomBlocks.endDate,
        reason: roomBlocks.reason,
        roomLabel: rooms.label,
      })
      .from(roomBlocks)
      .innerJoin(rooms, eq(rooms.id, roomBlocks.roomId))
      .where(eq(roomBlocks.id, input.blockId))
      .limit(1)
      .for("update");
    if (!block) {
      throw new RoomBlockNotFoundError();
    }

    const releasedNights = enumerateStayDates(block.startDate, block.endDate).length;
    await tx.delete(roomOccupancy).where(eq(roomOccupancy.roomBlockId, block.id));
    await tx.delete(roomBlocks).where(eq(roomBlocks.id, block.id));

    await writeAuditLog(tx, {
      actor: { type: "staff", userId: actor.id },
      action: "room_block.released",
      entityType: "room_block",
      entityId: block.id,
      summary: `Block on room ${block.roomLabel} (${block.startDate} to ${block.endDate}) released by ${actor.name}.`,
      metadata: {
        roomId: block.roomId,
        roomLabel: block.roomLabel,
        startDate: block.startDate,
        endDate: block.endDate,
        reason: block.reason,
        releasedNights,
      },
      at,
    });

    return {
      blockId: block.id,
      roomId: block.roomId,
      roomLabel: block.roomLabel,
      releasedNights,
    };
  });
}
