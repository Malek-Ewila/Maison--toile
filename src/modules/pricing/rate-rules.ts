import { and, eq, gt, lt } from "drizzle-orm";
import { db } from "@/db";
import type { DbExecutor } from "@/db/executor";
import { rateRuleRates, rateRules, roomTypes } from "@/db/schema";
import {
  BookingValidationError,
  RateRuleOverlapError,
  RoomTypeNotFoundError,
} from "@/modules/booking/errors";
import { assertStayRange } from "@/modules/booking/dates";
import type { PricingRateRule } from "./pricing";

const MAX_RATE_MINOR = 2_147_483_647;

export type CreateRateRuleInput = {
  roomTypeId: string;
  label: string;
  startDate: string;
  endDate: string;
  /** Complete matrix for guest counts 1..maxGuests. */
  rates: Record<number, number>;
  createdByUserId?: string | null;
};

export function validateCompleteMatrix(
  rates: Record<number, number>,
  maxGuests: number,
  label: string,
): Array<{ guestCount: number; nightlyRateMinor: number }> {
  const expected = Array.from({ length: maxGuests }, (_, index) => index + 1);
  const actual = Object.keys(rates)
    .map(Number)
    .filter((count) => Number.isInteger(count))
    .sort((a, b) => a - b);

  if (
    expected.length !== actual.length ||
    expected.some((count, index) => count !== actual[index])
  ) {
    throw new BookingValidationError(
      `Rate matrix for "${label}" must cover exactly guest counts 1..${maxGuests}.`,
    );
  }

  return expected.map((guestCount) => {
    const amount = rates[guestCount];
    if (!Number.isInteger(amount) || amount <= 0 || amount > MAX_RATE_MINOR) {
      throw new BookingValidationError(
        `Rate for "${label}" at ${guestCount} guest(s) must be a positive integer in piastres.`,
      );
    }
    return { guestCount, nightlyRateMinor: amount };
  });
}

export async function createRateRuleInTransaction(
  tx: DbExecutor,
  input: CreateRateRuleInput,
): Promise<PricingRateRule> {
  const label = input.label.trim();
  if (!label || label.length > 120) {
    throw new BookingValidationError("Rate rule label must be between 1 and 120 characters.");
  }
  assertStayRange(input.startDate, input.endDate);

  const [roomType] = await tx
    .select({ id: roomTypes.id, maxGuests: roomTypes.maxGuests })
    .from(roomTypes)
    .where(eq(roomTypes.id, input.roomTypeId))
    .limit(1)
    .for("update");

  if (!roomType) {
    throw new RoomTypeNotFoundError();
  }

  const matrix = validateCompleteMatrix(input.rates, roomType.maxGuests, label);

  const [overlap] = await tx
    .select({ id: rateRules.id, label: rateRules.label })
    .from(rateRules)
    .where(
      and(
        eq(rateRules.roomTypeId, input.roomTypeId),
        lt(rateRules.startDate, input.endDate),
        gt(rateRules.endDate, input.startDate),
      ),
    )
    .limit(1)
    .for("update");

  if (overlap) {
    throw new RateRuleOverlapError(
      `Rate rule "${label}" overlaps existing rule "${overlap.label}" for this room type.`,
    );
  }

  const ruleId = crypto.randomUUID();
  await tx.insert(rateRules).values({
    id: ruleId,
    roomTypeId: input.roomTypeId,
    label,
    startDate: input.startDate,
    endDate: input.endDate,
    createdByUserId: input.createdByUserId ?? null,
  });
  await tx.insert(rateRuleRates).values(
    matrix.map((row) => ({
      rateRuleId: ruleId,
      guestCount: row.guestCount,
      nightlyRateMinor: row.nightlyRateMinor,
    })),
  );

  return {
    id: ruleId,
    label,
    startDate: input.startDate,
    endDate: input.endDate,
    rates: Object.fromEntries(matrix.map((row) => [row.guestCount, row.nightlyRateMinor])),
  };
}

/**
 * Create a date-range pricing override for a room type.
 *
 * MySQL has no range-exclusion constraint, so non-overlap is enforced here:
 * the parent room_types row is locked FOR UPDATE to serialise concurrent rule
 * creation for that room type, then overlapping half-open ranges are rejected.
 */
export async function createRateRule(input: CreateRateRuleInput): Promise<PricingRateRule> {
  return db.transaction((tx) => createRateRuleInTransaction(tx, input));
}
