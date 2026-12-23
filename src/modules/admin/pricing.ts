import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import type { DbExecutor } from "@/db/executor";
import {
  offerRoomTypes,
  offers,
  rateRuleRates,
  rateRules,
  roomTypes,
} from "@/db/schema";
import { writeAuditLog } from "@/modules/booking/audit";
import { isValidStayDate, normalizeBookingTimestamp } from "@/modules/booking/dates";
import { BookingValidationError, OfferNotFoundError } from "@/modules/booking/errors";
import {
  formatPercentHundredths,
  parsePercentToHundredths,
} from "@/modules/pricing/percent";
import { createRateRuleInTransaction } from "@/modules/pricing/rate-rules";
import { assertActiveAdmin } from "@/modules/staff/authorization";

export type AdminCreateRateRuleInput = {
  actorUserId: string;
  roomTypeId: string;
  label: string;
  startDate: string;
  endDate: string;
  rates: Record<number, number>;
};

export async function createAdminRateRule(
  input: AdminCreateRateRuleInput,
  options: { now?: Date } = {},
) {
  const at = normalizeBookingTimestamp(options.now ?? new Date());

  return db.transaction(async (tx) => {
    const actor = await assertActiveAdmin(tx, input.actorUserId);
    const rule = await createRateRuleInTransaction(tx, {
      roomTypeId: input.roomTypeId,
      label: input.label,
      startDate: input.startDate,
      endDate: input.endDate,
      rates: input.rates,
      createdByUserId: actor.id,
    });

    await tx
      .update(rateRules)
      .set({ updatedAt: at })
      .where(eq(rateRules.id, rule.id));

    await writeAuditLog(tx, {
      actor: { type: "staff", userId: actor.id },
      action: "pricing.rate_rule_created",
      entityType: "rate_rule",
      entityId: rule.id,
      summary: `Rate rule "${rule.label}" created by ${actor.name} for ${rule.startDate} to ${rule.endDate}.`,
      metadata: {
        roomTypeId: input.roomTypeId,
        label: rule.label,
        startDate: rule.startDate,
        endDate: rule.endDate,
        rates: rule.rates,
      },
      at,
    });

    return rule;
  });
}

export async function deleteAdminRateRule(
  input: { actorUserId: string; rateRuleId: string },
  options: { now?: Date } = {},
) {
  const at = normalizeBookingTimestamp(options.now ?? new Date());

  return db.transaction(async (tx) => {
    const actor = await assertActiveAdmin(tx, input.actorUserId);
    const [lookup] = await tx
      .select({ id: rateRules.id, roomTypeId: rateRules.roomTypeId })
      .from(rateRules)
      .where(eq(rateRules.id, input.rateRuleId))
      .limit(1);
    if (!lookup) {
      throw new BookingValidationError("Rate rule was not found.");
    }

    // Lock the room type first so deletion serialises with overlapping-rule creation.
    await tx
      .select({ id: roomTypes.id })
      .from(roomTypes)
      .where(eq(roomTypes.id, lookup.roomTypeId))
      .limit(1)
      .for("update");

    const [rule] = await tx
      .select()
      .from(rateRules)
      .where(eq(rateRules.id, lookup.id))
      .limit(1)
      .for("update");
    if (!rule) {
      throw new BookingValidationError("Rate rule was not found.");
    }
    const rates = await tx
      .select({
        guestCount: rateRuleRates.guestCount,
        nightlyRateMinor: rateRuleRates.nightlyRateMinor,
      })
      .from(rateRuleRates)
      .where(eq(rateRuleRates.rateRuleId, rule.id));

    await tx.delete(rateRules).where(eq(rateRules.id, rule.id));

    await writeAuditLog(tx, {
      actor: { type: "staff", userId: actor.id },
      action: "pricing.rate_rule_deleted",
      entityType: "rate_rule",
      entityId: rule.id,
      summary: `Rate rule "${rule.label}" deleted by ${actor.name}. Existing reservation night snapshots were preserved.`,
      metadata: {
        roomTypeId: rule.roomTypeId,
        label: rule.label,
        startDate: rule.startDate,
        endDate: rule.endDate,
        rates: Object.fromEntries(rates.map((row) => [row.guestCount, row.nightlyRateMinor])),
      },
      at,
    });

    return { rateRuleId: rule.id, roomTypeId: rule.roomTypeId };
  });
}

export type AdminOfferInput = {
  actorUserId: string;
  name: string;
  description?: string | null;
  discountPercent: string;
  minNights: number;
  validFrom: string;
  validTo: string;
  active?: boolean;
  roomTypeIds: string[];
};

export type AdminUpdateOfferInput = AdminOfferInput & { offerId: string };

function validateOfferFields(input: AdminOfferInput) {
  const name = input.name.trim();
  if (!name || name.length > 120) {
    throw new BookingValidationError("Offer name must be between 1 and 120 characters.");
  }
  const description = input.description?.trim() || null;
  if (description && description.length > 4000) {
    throw new BookingValidationError("Offer description must be 4000 characters or fewer.");
  }

  let hundredths: number;
  try {
    hundredths = parsePercentToHundredths(input.discountPercent.trim());
  } catch {
    throw new BookingValidationError("Enter a discount percent such as 10 or 12.5.");
  }
  if (hundredths <= 0 || hundredths > 10_000) {
    throw new BookingValidationError("Discount percent must be greater than 0 and at most 100.");
  }
  if (!Number.isInteger(input.minNights) || input.minNights < 1 || input.minNights > 3650) {
    throw new BookingValidationError("Minimum nights must be a whole number of at least 1.");
  }
  if (!isValidStayDate(input.validFrom) || !isValidStayDate(input.validTo)) {
    throw new BookingValidationError("Offer validity dates must be valid calendar dates.");
  }
  if (input.validFrom > input.validTo) {
    throw new BookingValidationError("Offer valid-from date must be on or before valid-to date.");
  }
  const roomTypeIds = Array.from(new Set(input.roomTypeIds.map((id) => id.trim()).filter(Boolean)));
  if (roomTypeIds.length === 0) {
    throw new BookingValidationError("Select at least one eligible room type for this offer.");
  }

  return {
    name,
    description,
    discountPercent: formatPercentHundredths(hundredths),
    minNights: input.minNights,
    validFrom: input.validFrom,
    validTo: input.validTo,
    active: input.active ?? true,
    roomTypeIds,
  };
}

async function assertRoomTypesExist(tx: DbExecutor, roomTypeIds: string[]) {
  const rows = await tx
    .select({ id: roomTypes.id })
    .from(roomTypes)
    .where(inArray(roomTypes.id, roomTypeIds));
  if (rows.length !== roomTypeIds.length) {
    throw new BookingValidationError("One or more selected room types were not found.");
  }
}

async function replaceOfferRoomTypes(
  tx: DbExecutor,
  offerId: string,
  roomTypeIds: string[],
): Promise<void> {
  await tx.delete(offerRoomTypes).where(eq(offerRoomTypes.offerId, offerId));
  await tx.insert(offerRoomTypes).values(roomTypeIds.map((roomTypeId) => ({ offerId, roomTypeId })));
}

export async function createAdminOffer(
  input: AdminOfferInput,
  options: { now?: Date } = {},
) {
  const at = normalizeBookingTimestamp(options.now ?? new Date());

  return db.transaction(async (tx) => {
    const actor = await assertActiveAdmin(tx, input.actorUserId);
    const fields = validateOfferFields(input);
    await assertRoomTypesExist(tx, fields.roomTypeIds);

    const offerId = crypto.randomUUID();
    await tx.insert(offers).values({
      id: offerId,
      name: fields.name,
      description: fields.description,
      discountPercent: fields.discountPercent,
      minNights: fields.minNights,
      validFrom: fields.validFrom,
      validTo: fields.validTo,
      active: fields.active,
      createdAt: at,
      updatedAt: at,
    });
    await replaceOfferRoomTypes(tx, offerId, fields.roomTypeIds);

    await writeAuditLog(tx, {
      actor: { type: "staff", userId: actor.id },
      action: "offer.created",
      entityType: "offer",
      entityId: offerId,
      summary: `Offer "${fields.name}" (${fields.discountPercent}% for ${fields.minNights}+ nights) created by ${actor.name}.`,
      metadata: { offerId, ...fields },
      at,
    });

    return { offerId, ...fields };
  });
}

export async function updateAdminOffer(
  input: AdminUpdateOfferInput,
  options: { now?: Date } = {},
) {
  const at = normalizeBookingTimestamp(options.now ?? new Date());

  return db.transaction(async (tx) => {
    const actor = await assertActiveAdmin(tx, input.actorUserId);
    const [existing] = await tx
      .select()
      .from(offers)
      .where(eq(offers.id, input.offerId))
      .limit(1)
      .for("update");
    if (!existing) {
      throw new OfferNotFoundError();
    }
    const fields = validateOfferFields(input);
    await assertRoomTypesExist(tx, fields.roomTypeIds);
    const existingLinks = await tx
      .select({ roomTypeId: offerRoomTypes.roomTypeId })
      .from(offerRoomTypes)
      .where(eq(offerRoomTypes.offerId, existing.id));

    await tx
      .update(offers)
      .set({
        name: fields.name,
        description: fields.description,
        discountPercent: fields.discountPercent,
        minNights: fields.minNights,
        validFrom: fields.validFrom,
        validTo: fields.validTo,
        active: fields.active,
        updatedAt: at,
      })
      .where(eq(offers.id, existing.id));
    await replaceOfferRoomTypes(tx, existing.id, fields.roomTypeIds);

    await writeAuditLog(tx, {
      actor: { type: "staff", userId: actor.id },
      action: "offer.updated",
      entityType: "offer",
      entityId: existing.id,
      summary: `Offer "${fields.name}" updated by ${actor.name}. Existing reservation offer snapshots were not changed.`,
      metadata: {
        offerId: existing.id,
        before: {
          name: existing.name,
          discountPercent: existing.discountPercent,
          minNights: existing.minNights,
          validFrom: existing.validFrom,
          validTo: existing.validTo,
          active: existing.active,
          roomTypeIds: existingLinks.map((link) => link.roomTypeId),
        },
        after: fields,
      },
      at,
    });

    return { offerId: existing.id, ...fields };
  });
}

export async function setAdminOfferActive(
  input: { actorUserId: string; offerId: string; active: boolean },
  options: { now?: Date } = {},
) {
  const at = normalizeBookingTimestamp(options.now ?? new Date());

  return db.transaction(async (tx) => {
    const actor = await assertActiveAdmin(tx, input.actorUserId);
    const [existing] = await tx
      .select({ id: offers.id, name: offers.name, active: offers.active })
      .from(offers)
      .where(eq(offers.id, input.offerId))
      .limit(1)
      .for("update");
    if (!existing) {
      throw new OfferNotFoundError();
    }
    await tx
      .update(offers)
      .set({ active: input.active, updatedAt: at })
      .where(eq(offers.id, existing.id));

    await writeAuditLog(tx, {
      actor: { type: "staff", userId: actor.id },
      action: "offer.updated",
      entityType: "offer",
      entityId: existing.id,
      summary: `Offer "${existing.name}" ${input.active ? "activated" : "deactivated"} by ${actor.name}.`,
      metadata: { offerId: existing.id, before: { active: existing.active }, after: { active: input.active } },
      at,
    });

    return { offerId: existing.id, active: input.active };
  });
}

export async function deleteAdminOffer(
  input: { actorUserId: string; offerId: string },
  options: { now?: Date } = {},
) {
  const at = normalizeBookingTimestamp(options.now ?? new Date());

  return db.transaction(async (tx) => {
    const actor = await assertActiveAdmin(tx, input.actorUserId);
    const [existing] = await tx
      .select({
        id: offers.id,
        name: offers.name,
        discountPercent: offers.discountPercent,
        minNights: offers.minNights,
        validFrom: offers.validFrom,
        validTo: offers.validTo,
        active: offers.active,
      })
      .from(offers)
      .where(eq(offers.id, input.offerId))
      .limit(1)
      .for("update");
    if (!existing) {
      throw new OfferNotFoundError();
    }
    const links = await tx
      .select({ roomTypeId: offerRoomTypes.roomTypeId })
      .from(offerRoomTypes)
      .where(eq(offerRoomTypes.offerId, existing.id));
    await tx.delete(offers).where(eq(offers.id, existing.id));

    await writeAuditLog(tx, {
      actor: { type: "staff", userId: actor.id },
      action: "offer.deleted",
      entityType: "offer",
      entityId: existing.id,
      summary: `Offer "${existing.name}" deleted by ${actor.name}. Historical reservation offer names remain in snapshots.`,
      metadata: {
        ...existing,
        roomTypeIds: links.map((link) => link.roomTypeId),
      },
      at,
    });

    return { offerId: existing.id };
  });
}
