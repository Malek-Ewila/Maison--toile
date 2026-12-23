import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import type { DbExecutor } from "@/db/executor";
import {
  rateRuleRates,
  rateRules,
  reservations,
  roomOccupancy,
  rooms,
  roomTypeBaseRates,
  roomTypes,
} from "@/db/schema";
import {
  BookingValidationError,
  RoomNotFoundError,
  RoomTypeNotFoundError,
} from "@/modules/booking/errors";
import { normalizeBookingTimestamp } from "@/modules/booking/dates";
import { isDuplicateKeyError } from "@/modules/booking/mysql-errors";
import { writeAuditLog } from "@/modules/booking/audit";
import { validateCompleteMatrix } from "@/modules/pricing/rate-rules";
import { assertActiveAdmin } from "@/modules/staff/authorization";

export type RoomTypeInput = {
  actorUserId: string;
  name: string;
  slug: string;
  description: string;
  maxGuests: number;
  amenities: string[];
  sortOrder: number;
  active?: boolean;
  rates: Record<number, number>;
};

export type UpdateRoomTypeInput = Omit<RoomTypeInput, "rates"> & {
  roomTypeId: string;
  rates?: Record<number, number>;
};

export type UpdateBaseRatesInput = {
  actorUserId: string;
  roomTypeId: string;
  rates: Record<number, number>;
};

export type CreateRoomInput = {
  actorUserId: string;
  roomTypeId: string;
  label: string;
  notes?: string | null;
  active?: boolean;
};

export type UpdateRoomInput = {
  actorUserId: string;
  roomId: string;
  roomTypeId?: string;
  label: string;
  notes?: string | null;
  active?: boolean;
};

const MAX_RATE_MINOR = 2_147_483_647;
const ACTIVE_GUEST_STATUSES = ["pending_payment", "confirmed", "checked_in"] as const;

function cleanText(value: string): string {
  return value.trim();
}

function validateRoomTypeFields(input: {
  name: string;
  slug: string;
  description: string;
  maxGuests: number;
  amenities: string[];
  sortOrder: number;
}) {
  const name = cleanText(input.name);
  if (!name || name.length > 120) {
    throw new BookingValidationError("Room type name must be between 1 and 120 characters.");
  }
  const slug = cleanText(input.slug).toLowerCase();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 120) {
    throw new BookingValidationError(
      "Room type slug must contain lowercase letters, digits and single hyphens (max 120 characters).",
    );
  }
  const description = input.description.trim();
  if (!description) {
    throw new BookingValidationError("Room type description is required.");
  }
  if (!Number.isInteger(input.maxGuests) || input.maxGuests < 1 || input.maxGuests > 20) {
    throw new BookingValidationError("Maximum guests must be a whole number between 1 and 20.");
  }
  if (!Number.isInteger(input.sortOrder) || input.sortOrder < 0) {
    throw new BookingValidationError("Sort order must be a non-negative whole number.");
  }
  const amenities = Array.from(
    new Set(
      input.amenities
        .map((item) => item.trim())
        .filter((item) => item.length > 0),
    ),
  );
  if (amenities.length > 40 || amenities.some((item) => item.length > 120)) {
    throw new BookingValidationError("Amenities must be at most 40 items of up to 120 characters each.");
  }
  return { name, slug, description, amenities, maxGuests: input.maxGuests, sortOrder: input.sortOrder };
}

function validateRoomFields(input: { label: string; notes?: string | null }) {
  const label = input.label.trim();
  if (!label || label.length > 20) {
    throw new BookingValidationError("Room label must be between 1 and 20 characters.");
  }
  const notes = input.notes?.trim() || null;
  if (notes && notes.length > 4000) {
    throw new BookingValidationError("Room notes must be 4000 characters or fewer.");
  }
  return { label, notes };
}

async function replaceBaseRates(
  tx: DbExecutor,
  roomTypeId: string,
  matrix: Array<{ guestCount: number; nightlyRateMinor: number }>,
  at: Date,
): Promise<void> {
  const existing = await tx
    .select({
      guestCount: roomTypeBaseRates.guestCount,
      nightlyRateMinor: roomTypeBaseRates.nightlyRateMinor,
    })
    .from(roomTypeBaseRates)
    .where(eq(roomTypeBaseRates.roomTypeId, roomTypeId))
    .for("update");
  const existingByCount = new Map(existing.map((row) => [row.guestCount, row.nightlyRateMinor]));
  const expectedCounts = matrix.map((row) => row.guestCount);

  for (const row of matrix) {
    if (existingByCount.has(row.guestCount)) {
      await tx
        .update(roomTypeBaseRates)
        .set({ nightlyRateMinor: row.nightlyRateMinor, updatedAt: at })
        .where(
          and(
            eq(roomTypeBaseRates.roomTypeId, roomTypeId),
            eq(roomTypeBaseRates.guestCount, row.guestCount),
          ),
        );
    } else {
      await tx.insert(roomTypeBaseRates).values({
        roomTypeId,
        guestCount: row.guestCount,
        nightlyRateMinor: row.nightlyRateMinor,
        createdAt: at,
        updatedAt: at,
      });
    }
  }

  const obsolete = existing
    .map((row) => row.guestCount)
    .filter((count) => !expectedCounts.includes(count));
  if (obsolete.length > 0) {
    await tx
      .delete(roomTypeBaseRates)
      .where(
        and(
          eq(roomTypeBaseRates.roomTypeId, roomTypeId),
          inArray(roomTypeBaseRates.guestCount, obsolete),
        ),
      );
  }
}

async function readBaseRates(
  tx: DbExecutor,
  roomTypeId: string,
): Promise<Record<number, number>> {
  const rows = await tx
    .select({
      guestCount: roomTypeBaseRates.guestCount,
      nightlyRateMinor: roomTypeBaseRates.nightlyRateMinor,
    })
    .from(roomTypeBaseRates)
    .where(eq(roomTypeBaseRates.roomTypeId, roomTypeId));
  return Object.fromEntries(rows.map((row) => [row.guestCount, row.nightlyRateMinor]));
}

export async function createRoomType(
  input: RoomTypeInput,
  options: { now?: Date } = {},
) {
  const at = normalizeBookingTimestamp(options.now ?? new Date());

  return db.transaction(async (tx) => {
    const actor = await assertActiveAdmin(tx, input.actorUserId);
    const fields = validateRoomTypeFields(input);
    const matrix = validateCompleteMatrix(
      input.rates,
      fields.maxGuests,
      fields.name,
    );

    const roomTypeId = crypto.randomUUID();
    try {
      await tx.insert(roomTypes).values({
        id: roomTypeId,
        ...fields,
        active: input.active ?? true,
        createdAt: at,
        updatedAt: at,
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new BookingValidationError("A room type with that slug already exists.");
      }
      throw error;
    }

    await tx.insert(roomTypeBaseRates).values(
      matrix.map((row) => ({
        roomTypeId,
        guestCount: row.guestCount,
        nightlyRateMinor: row.nightlyRateMinor,
        createdAt: at,
        updatedAt: at,
      })),
    );

    await writeAuditLog(tx, {
      actor: { type: "staff", userId: actor.id },
      action: "catalog.room_type_created",
      entityType: "room_type",
      entityId: roomTypeId,
      summary: `Room type "${fields.name}" created by ${actor.name} with base matrix 1..${fields.maxGuests}.`,
      metadata: { ...fields, active: input.active ?? true, rates: input.rates },
      at,
    });

    return { roomTypeId, ...fields, baseRates: input.rates };
  });
}

export async function updateRoomType(
  input: UpdateRoomTypeInput,
  options: { now?: Date } = {},
) {
  const at = normalizeBookingTimestamp(options.now ?? new Date());

  return db.transaction(async (tx) => {
    const actor = await assertActiveAdmin(tx, input.actorUserId);
    const [existing] = await tx
      .select()
      .from(roomTypes)
      .where(eq(roomTypes.id, input.roomTypeId))
      .limit(1)
      .for("update");
    if (!existing) {
      throw new RoomTypeNotFoundError("Room type was not found.");
    }

    const fields = validateRoomTypeFields(input);
    const previousRates = await readBaseRates(tx, existing.id);
    let nextRates: Record<number, number> | null = null;
    let matrix: Array<{ guestCount: number; nightlyRateMinor: number }> | null = null;

    if (fields.maxGuests !== existing.maxGuests || input.rates !== undefined) {
      if (input.rates === undefined) {
        throw new BookingValidationError(
          "Provide the complete base rate matrix when changing maximum guests.",
        );
      }
      matrix = validateCompleteMatrix(input.rates, fields.maxGuests, fields.name);
      nextRates = Object.fromEntries(
        matrix.map((row) => [row.guestCount, row.nightlyRateMinor]),
      );
    }

    if (fields.maxGuests < existing.maxGuests) {
      const highGuests = await tx
        .select({ id: reservations.id, guestCount: reservations.guestCount })
        .from(reservations)
        .where(
          and(
            eq(reservations.roomTypeId, existing.id),
            inArray(reservations.status, [...ACTIVE_GUEST_STATUSES]),
          ),
        );
      if (highGuests.some((row) => row.guestCount > fields.maxGuests)) {
        throw new BookingValidationError(
          "Cannot lower maximum guests while active reservations exceed the new limit.",
        );
      }
    }

    try {
      await tx
        .update(roomTypes)
        .set({ ...fields, active: input.active ?? existing.active, updatedAt: at })
        .where(eq(roomTypes.id, existing.id));
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new BookingValidationError("A room type with that slug already exists.");
      }
      throw error;
    }

    if (matrix) {
      await replaceBaseRates(tx, existing.id, matrix, at);
      if (fields.maxGuests < existing.maxGuests) {
        const ruleRows = await tx
          .select({ id: rateRules.id })
          .from(rateRules)
          .where(eq(rateRules.roomTypeId, existing.id));
        if (ruleRows.length > 0) {
          await tx
            .delete(rateRuleRates)
            .where(
              and(
                inArray(
                  rateRuleRates.rateRuleId,
                  ruleRows.map((rule) => rule.id),
                ),
                inArray(
                  rateRuleRates.guestCount,
                  Array.from(
                    { length: existing.maxGuests - fields.maxGuests },
                    (_, index) => fields.maxGuests + 1 + index,
                  ),
                ),
              ),
            );
        }
      }
    }

    await writeAuditLog(tx, {
      actor: { type: "staff", userId: actor.id },
      action: "catalog.room_type_updated",
      entityType: "room_type",
      entityId: existing.id,
      summary: `Room type "${fields.name}" updated by ${actor.name}.`,
      metadata: {
        before: {
          name: existing.name,
          slug: existing.slug,
          maxGuests: existing.maxGuests,
          active: existing.active,
          rates: previousRates,
        },
        after: {
          name: fields.name,
          slug: fields.slug,
          maxGuests: fields.maxGuests,
          active: input.active ?? existing.active,
          rates: nextRates ?? previousRates,
        },
      },
      at,
    });

    return {
      roomTypeId: existing.id,
      ...fields,
      active: input.active ?? existing.active,
      baseRates: nextRates ?? previousRates,
    };
  });
}

export async function updateBaseRateMatrix(
  input: UpdateBaseRatesInput,
  options: { now?: Date } = {},
) {
  const at = normalizeBookingTimestamp(options.now ?? new Date());

  return db.transaction(async (tx) => {
    const actor = await assertActiveAdmin(tx, input.actorUserId);
    const [roomType] = await tx
      .select({ id: roomTypes.id, name: roomTypes.name, maxGuests: roomTypes.maxGuests })
      .from(roomTypes)
      .where(eq(roomTypes.id, input.roomTypeId))
      .limit(1)
      .for("update");
    if (!roomType) {
      throw new RoomTypeNotFoundError("Room type was not found.");
    }

    const matrix = validateCompleteMatrix(input.rates, roomType.maxGuests, roomType.name);
    const before = await readBaseRates(tx, roomType.id);
    for (const row of matrix) {
      if (!Number.isInteger(row.nightlyRateMinor) || row.nightlyRateMinor <= 0 || row.nightlyRateMinor > MAX_RATE_MINOR) {
        throw new BookingValidationError("Base rates must be positive integers in piastres.");
      }
    }
    await replaceBaseRates(tx, roomType.id, matrix, at);
    const after = Object.fromEntries(matrix.map((row) => [row.guestCount, row.nightlyRateMinor]));

    await writeAuditLog(tx, {
      actor: { type: "staff", userId: actor.id },
      action: "pricing.base_rates_updated",
      entityType: "room_type",
      entityId: roomType.id,
      summary: `Base rate matrix for "${roomType.name}" updated by ${actor.name}. Existing reservation snapshots were not changed.`,
      metadata: { roomTypeId: roomType.id, before, after },
      at,
    });

    return { roomTypeId: roomType.id, rates: after };
  });
}

export async function createRoom(
  input: CreateRoomInput,
  options: { now?: Date } = {},
) {
  const at = normalizeBookingTimestamp(options.now ?? new Date());

  return db.transaction(async (tx) => {
    const actor = await assertActiveAdmin(tx, input.actorUserId);
    const fields = validateRoomFields(input);
    const [roomType] = await tx
      .select({ id: roomTypes.id, name: roomTypes.name })
      .from(roomTypes)
      .where(eq(roomTypes.id, input.roomTypeId))
      .limit(1);
    if (!roomType) {
      throw new RoomTypeNotFoundError("Room type was not found.");
    }

    const roomId = crypto.randomUUID();
    try {
      await tx.insert(rooms).values({
        id: roomId,
        roomTypeId: roomType.id,
        label: fields.label,
        notes: fields.notes,
        active: input.active ?? true,
        createdAt: at,
        updatedAt: at,
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new BookingValidationError("A room with that label already exists.");
      }
      throw error;
    }

    await writeAuditLog(tx, {
      actor: { type: "staff", userId: actor.id },
      action: "catalog.room_created",
      entityType: "room",
      entityId: roomId,
      summary: `Room ${fields.label} (${roomType.name}) created by ${actor.name}.`,
      metadata: { roomId, roomTypeId: roomType.id, ...fields, active: input.active ?? true },
      at,
    });

    return { roomId, roomTypeId: roomType.id, ...fields, active: input.active ?? true };
  });
}

export async function updateRoom(
  input: UpdateRoomInput,
  options: { now?: Date } = {},
) {
  const at = normalizeBookingTimestamp(options.now ?? new Date());

  return db.transaction(async (tx) => {
    const actor = await assertActiveAdmin(tx, input.actorUserId);
    const fields = validateRoomFields(input);
    const [existing] = await tx
      .select()
      .from(rooms)
      .where(eq(rooms.id, input.roomId))
      .limit(1)
      .for("update");
    if (!existing) {
      throw new RoomNotFoundError();
    }

    const nextRoomTypeId = input.roomTypeId ?? existing.roomTypeId;
    if (nextRoomTypeId !== existing.roomTypeId) {
      const [roomType] = await tx
        .select({ id: roomTypes.id })
        .from(roomTypes)
        .where(eq(roomTypes.id, nextRoomTypeId))
        .limit(1);
      if (!roomType) {
        throw new RoomTypeNotFoundError("Room type was not found.");
      }
      const [reservation] = await tx
        .select({ id: reservations.id })
        .from(reservations)
        .where(eq(reservations.roomId, existing.id))
        .limit(1);
      const [occupancy] = await tx
        .select({ stayDate: roomOccupancy.stayDate })
        .from(roomOccupancy)
        .where(eq(roomOccupancy.roomId, existing.id))
        .limit(1);
      if (reservation || occupancy) {
        throw new BookingValidationError(
          "A room's type cannot be changed once it has reservation or block history.",
        );
      }
    }

    try {
      await tx
        .update(rooms)
        .set({
          roomTypeId: nextRoomTypeId,
          label: fields.label,
          notes: fields.notes,
          active: input.active ?? existing.active,
          updatedAt: at,
        })
        .where(eq(rooms.id, existing.id));
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new BookingValidationError("A room with that label already exists.");
      }
      throw error;
    }

    await writeAuditLog(tx, {
      actor: { type: "staff", userId: actor.id },
      action: "catalog.room_updated",
      entityType: "room",
      entityId: existing.id,
      summary: `Room ${fields.label} updated by ${actor.name}.`,
      metadata: {
        before: {
          roomTypeId: existing.roomTypeId,
          label: existing.label,
          notes: existing.notes,
          active: existing.active,
        },
        after: {
          roomTypeId: nextRoomTypeId,
          label: fields.label,
          notes: fields.notes,
          active: input.active ?? existing.active,
        },
      },
      at,
    });

    return {
      roomId: existing.id,
      roomTypeId: nextRoomTypeId,
      ...fields,
      active: input.active ?? existing.active,
    };
  });
}

export async function setRoomActive(
  input: { actorUserId: string; roomId: string; active: boolean },
  options: { now?: Date } = {},
) {
  const at = normalizeBookingTimestamp(options.now ?? new Date());

  return db.transaction(async (tx) => {
    const actor = await assertActiveAdmin(tx, input.actorUserId);
    const [existing] = await tx
      .select({ id: rooms.id, label: rooms.label, active: rooms.active })
      .from(rooms)
      .where(eq(rooms.id, input.roomId))
      .limit(1)
      .for("update");
    if (!existing) {
      throw new RoomNotFoundError();
    }
    await tx
      .update(rooms)
      .set({ active: input.active, updatedAt: at })
      .where(eq(rooms.id, existing.id));

    await writeAuditLog(tx, {
      actor: { type: "staff", userId: actor.id },
      action: "catalog.room_updated",
      entityType: "room",
      entityId: existing.id,
      summary: `Room ${existing.label} ${input.active ? "activated" : "deactivated"} by ${actor.name}. Existing reservations remain valid.`,
      metadata: {
        roomId: existing.id,
        before: { active: existing.active },
        after: { active: input.active },
      },
      at,
    });

    return { roomId: existing.id, active: input.active };
  });
}
