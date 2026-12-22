import { BookingValidationError } from "@/modules/booking/errors";
import {
  guestPaymentAttemptTokenSchema,
  guestPaymentScenarioSchema,
} from "@/modules/booking/guest-validation";
import type { GuestPaymentScenario } from "@/modules/booking/guest-flow-shared";
import { createDemoPaymentProvider } from "./demo-provider";
import {
  processDepositPayment,
  type DepositPaymentOutcome,
} from "./deposit";
import type { PaymentProvider } from "./provider";

/**
 * Build a deterministic idempotency key for one checkout attempt. Refreshing
 * the checkout page creates a fresh attempt token (a new attempt is allowed),
 * while replaying or double-submitting the same form hits the existing payment
 * row instead of charging twice. The hold deadline is never changed here.
 */
export function buildGuestPaymentIdempotencyKey(
  reservationId: string,
  attemptToken: string,
): string {
  const key = `guest_deposit_${reservationId}_${attemptToken}`;
  if (key.length > 128) {
    throw new BookingValidationError("Payment attempt key is too long.");
  }
  return key;
}

export async function processGuestDemoPayment(
  input: {
    reservationId: string;
    scenario: GuestPaymentScenario | string;
    attemptToken: string;
  },
  options: { now?: Date; provider?: PaymentProvider } = {},
): Promise<DepositPaymentOutcome> {
  const reservationId = input.reservationId?.trim();
  if (!reservationId || reservationId.length > 36) {
    throw new BookingValidationError("A valid reservation id is required.");
  }

  const scenarioParsed = guestPaymentScenarioSchema.safeParse(input.scenario);
  if (!scenarioParsed.success) {
    throw new BookingValidationError(
      scenarioParsed.error.issues[0]?.message ?? "Choose a demo payment outcome.",
    );
  }

  const tokenParsed = guestPaymentAttemptTokenSchema.safeParse(input.attemptToken);
  if (!tokenParsed.success) {
    throw new BookingValidationError(
      tokenParsed.error.issues[0]?.message ?? "Choose a valid payment attempt token.",
    );
  }

  const idempotencyKey = buildGuestPaymentIdempotencyKey(reservationId, tokenParsed.data);
  const provider = options.provider ?? createDemoPaymentProvider(scenarioParsed.data);

  return processDepositPayment(
    {
      reservationId,
      idempotencyKey,
      metadata: { channel: "guest_checkout", scenario: scenarioParsed.data },
    },
    { now: options.now, provider },
  );
}
