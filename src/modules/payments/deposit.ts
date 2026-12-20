import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import type { DbExecutor } from "@/db/executor";
import { payments, reservations } from "@/db/schema";
import type { PaymentStatus, ReservationStatus } from "@/db/schema";
import { writeAuditLog } from "@/modules/booking/audit";
import { normalizeBookingTimestamp } from "@/modules/booking/dates";
import { BookingSettingsError, BookingValidationError, ReservationNotFoundError } from "@/modules/booking/errors";
import { expireLockedReservation } from "@/modules/booking/expiry";
import { isDuplicateKeyError } from "@/modules/booking/mysql-errors";
import { loadReservationForUpdate, reservationOwnsAllNights } from "@/modules/booking/occupancy";
import { createDemoPaymentProvider } from "./demo-provider";
import type { PaymentChargeResult, PaymentProvider } from "./provider";

export type ProcessDepositPaymentInput = {
  reservationId: string;
  /** Optional caller-supplied key; generated when omitted. */
  idempotencyKey?: string;
  metadata?: Record<string, unknown> | null;
};

export type ProcessDepositPaymentOptions = {
  now?: Date;
  provider?: PaymentProvider;
};

export type DepositPaymentOutcome = {
  paymentId: string;
  paymentStatus: PaymentStatus;
  reservationStatus: ReservationStatus;
  providerRef: string | null;
  failureReason: string | null;
};

function truncate(value: string, maxLength: number): string {
  return value.length > maxLength ? value.slice(0, maxLength) : value;
}

async function outcomeFromPaymentRecord(
  executor: DbExecutor,
  payment: typeof payments.$inferSelect,
): Promise<DepositPaymentOutcome> {
  const [reservation] = await executor
    .select({ status: reservations.status })
    .from(reservations)
    .where(eq(reservations.id, payment.reservationId))
    .limit(1);

  if (!reservation) {
    throw new ReservationNotFoundError();
  }

  return {
    paymentId: payment.id,
    paymentStatus: payment.status,
    reservationStatus: reservation.status,
    providerRef: payment.providerRef,
    failureReason: payment.failureReason,
  };
}

async function recordNonSuccessOutcome(
  paymentId: string,
  reservationId: string,
  status: "failed" | "exception",
  input: { providerRef: string | null; failureReason: string },
  at: Date,
): Promise<DepositPaymentOutcome> {
  return db.transaction(async (tx) => {
    const [payment] = await tx
      .select()
      .from(payments)
      .where(eq(payments.id, paymentId))
      .limit(1)
      .for("update");

    if (!payment) {
      throw new Error("Payment record disappeared while settling.");
    }
    if (payment.status !== "pending") {
      return outcomeFromPaymentRecord(tx, payment);
    }

    const failureReason = truncate(input.failureReason, 255);
    const providerRef = input.providerRef ? truncate(input.providerRef, 191) : null;

    await tx
      .update(payments)
      .set({
        status,
        providerRef,
        failureReason,
        processedAt: at,
        updatedAt: at,
      })
      .where(eq(payments.id, paymentId));

    await writeAuditLog(tx, {
      actor: { type: "guest" },
      action: status === "failed" ? "payment.failed" : "payment.exception",
      entityType: "payment",
      entityId: paymentId,
      reservationId,
      summary: failureReason,
      metadata: { providerRef },
      at,
    });

    return outcomeFromPaymentRecord(tx, {
      ...payment,
      status,
      providerRef,
      failureReason,
      processedAt: at,
      updatedAt: at,
    });
  });
}

async function settleSucceededCharge(
  paymentId: string,
  reservationId: string,
  charge: Extract<PaymentChargeResult, { status: "succeeded" }>,
  at: Date,
): Promise<DepositPaymentOutcome> {
  return db.transaction(async (tx) => {
    const reservation = await loadReservationForUpdate(tx, reservationId);
    if (!reservation) {
      throw new ReservationNotFoundError();
    }

    const [payment] = await tx
      .select()
      .from(payments)
      .where(eq(payments.id, paymentId))
      .limit(1)
      .for("update");

    if (!payment) {
      throw new Error("Payment record disappeared while settling.");
    }
    if (payment.status !== "pending") {
      return outcomeFromPaymentRecord(tx, payment);
    }
    if (payment.reservationId !== reservationId) {
      throw new BookingValidationError("Payment does not belong to this reservation.");
    }

    const providerRef = truncate(charge.providerRef, 191);

    const rejectSucceededPayment = async (
      failureReason: string,
      metadata: Record<string, unknown>,
      reservationStatus: ReservationStatus,
    ): Promise<DepositPaymentOutcome> => {
      const reason = truncate(failureReason, 255);
      await tx
        .update(payments)
        .set({
          status: "exception",
          providerRef,
          failureReason: reason,
          processedAt: at,
          updatedAt: at,
        })
        .where(eq(payments.id, paymentId));

      await writeAuditLog(tx, {
        actor: { type: "guest" },
        action: "payment.exception",
        entityType: "payment",
        entityId: paymentId,
        reservationId,
        summary: reason,
        metadata: { providerStatus: "succeeded", providerRef, ...metadata },
        at,
      });

      return {
        paymentId,
        paymentStatus: "exception",
        reservationStatus,
        providerRef,
        failureReason: reason,
      };
    };

    if (reservation.status !== "pending_payment") {
      return rejectSucceededPayment(
        "Payment succeeded but the reservation is no longer awaiting payment.",
        { reason: "reservation_not_pending", observedReservationStatus: reservation.status },
        reservation.status,
      );
    }

    if (
      !reservation.holdExpiresAt ||
      reservation.holdExpiresAt.getTime() <= at.getTime()
    ) {
      await expireLockedReservation(tx, reservation, at);
      return rejectSucceededPayment(
        "Payment succeeded after the hold expired; the reservation was not confirmed.",
        {
          reason: "hold_expired",
          holdExpiresAt: reservation.holdExpiresAt?.toISOString() ?? null,
        },
        "expired",
      );
    }

    const ownsAllNights = await reservationOwnsAllNights(tx, reservation, { lock: true });
    if (!ownsAllNights) {
      return rejectSucceededPayment(
        "Payment succeeded but room-night ownership had been lost; the reservation was not confirmed.",
        { reason: "occupancy_lost" },
        reservation.status,
      );
    }

    await tx
      .update(payments)
      .set({
        status: "succeeded",
        providerRef,
        failureReason: null,
        processedAt: at,
        updatedAt: at,
      })
      .where(eq(payments.id, paymentId));

    await tx
      .update(reservations)
      .set({
        status: "confirmed",
        confirmedAt: at,
        updatedAt: at,
      })
      .where(
        and(eq(reservations.id, reservationId), eq(reservations.status, "pending_payment")),
      );

    await writeAuditLog(tx, {
      actor: { type: "guest" },
      action: "payment.succeeded",
      entityType: "payment",
      entityId: paymentId,
      reservationId,
      summary: "Demo deposit payment succeeded.",
      metadata: { providerRef, amountMinor: payment.amountMinor, currency: payment.currency },
      at,
    });
    await writeAuditLog(tx, {
      actor: { type: "system" },
      action: "reservation.confirmed",
      entityType: "reservation",
      entityId: reservationId,
      reservationId,
      summary: "Online reservation confirmed automatically after deposit payment and validation.",
      metadata: { reference: reservation.reference, paymentId, providerRef },
      at,
    });

    return {
      paymentId,
      paymentStatus: "succeeded",
      reservationStatus: "confirmed",
      providerRef,
      failureReason: null,
    };
  });
}

/**
 * Process the demo deposit for an online reservation.
 *
 * The provider call happens after committing a pending payment row and without
 * holding reservation locks. Settlement then locks the reservation row and
 * re-checks status, hold deadline and occupancy before confirming. A successful
 * charge that arrives after expiry (or for a reservation that is no longer
 * pending / has lost occupancy) is recorded as a payment exception and never
 * confirms the reservation.
 */
export async function processDepositPayment(
  input: ProcessDepositPaymentInput,
  options: ProcessDepositPaymentOptions = {},
): Promise<DepositPaymentOutcome> {
  if (!input.reservationId || input.reservationId.length > 36) {
    throw new BookingValidationError("A valid reservation id is required.");
  }

  const at = normalizeBookingTimestamp(options.now ?? new Date());
  const provider = options.provider ?? createDemoPaymentProvider("succeed");

  let idempotencyKey = input.idempotencyKey?.trim();
  if (idempotencyKey !== undefined) {
    if (!idempotencyKey || idempotencyKey.length > 128) {
      throw new BookingValidationError(
        "Idempotency key must be between 1 and 128 characters.",
      );
    }
  } else {
    idempotencyKey = `deposit_${randomUUID()}`;
  }

  const [existingByKey] = await db
    .select()
    .from(payments)
    .where(eq(payments.idempotencyKey, idempotencyKey))
    .limit(1);

  if (existingByKey) {
    if (existingByKey.reservationId !== input.reservationId) {
      throw new BookingValidationError(
        "That idempotency key is already used by another reservation.",
      );
    }
    return outcomeFromPaymentRecord(db, existingByKey);
  }

  const [reservation] = await db
    .select()
    .from(reservations)
    .where(eq(reservations.id, input.reservationId))
    .limit(1);

  if (!reservation) {
    throw new ReservationNotFoundError();
  }
  if (reservation.source !== "online") {
    throw new BookingValidationError("Only online reservations accept online deposit payments.");
  }
  if (reservation.currency !== "EGP") {
    throw new BookingSettingsError("Only EGP payments are supported.");
  }
  if (reservation.depositDueMinor <= 0) {
    throw new BookingValidationError("This reservation has no deposit due.");
  }

  const paymentId = crypto.randomUUID();
  try {
    await db.insert(payments).values({
      id: paymentId,
      reservationId: reservation.id,
      provider: provider.id,
      status: "pending",
      amountMinor: reservation.depositDueMinor,
      currency: reservation.currency,
      idempotencyKey,
      metadata: input.metadata ?? null,
      createdAt: at,
      updatedAt: at,
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      const [concurrent] = await db
        .select()
        .from(payments)
        .where(eq(payments.idempotencyKey, idempotencyKey))
        .limit(1);
      if (concurrent) {
        if (concurrent.reservationId !== input.reservationId) {
          throw new BookingValidationError(
            "That idempotency key is already used by another reservation.",
          );
        }
        return outcomeFromPaymentRecord(db, concurrent);
      }
    }
    throw error;
  }

  let charge: PaymentChargeResult;
  try {
    charge = await provider.charge({
      paymentId,
      reservationId: reservation.id,
      amountMinor: reservation.depositDueMinor,
      currency: "EGP",
      idempotencyKey,
      metadata: input.metadata ?? null,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown provider failure";
    return recordNonSuccessOutcome(
      paymentId,
      reservation.id,
      "exception",
      {
        providerRef: null,
        failureReason: `Payment provider error: ${truncate(message, 200)}`,
      },
      at,
    );
  }

  if (charge.status === "failed") {
    return recordNonSuccessOutcome(
      paymentId,
      reservation.id,
      "failed",
      {
        providerRef: charge.providerRef ?? null,
        failureReason: charge.failureReason || "Payment was declined.",
      },
      at,
    );
  }

  if (charge.status === "pending") {
    return db.transaction(async (tx) => {
      const [payment] = await tx
        .select()
        .from(payments)
        .where(eq(payments.id, paymentId))
        .limit(1)
        .for("update");
      if (!payment) {
        throw new Error("Payment record disappeared while settling.");
      }
      if (payment.status !== "pending") {
        return outcomeFromPaymentRecord(tx, payment);
      }
      const providerRef = charge.providerRef ? truncate(charge.providerRef, 191) : null;
      if (providerRef) {
        await tx
          .update(payments)
          .set({ providerRef, updatedAt: at })
          .where(eq(payments.id, paymentId));
      }
      return outcomeFromPaymentRecord(tx, { ...payment, providerRef });
    });
  }

  if (!charge.providerRef) {
    return recordNonSuccessOutcome(
      paymentId,
      reservation.id,
      "exception",
      {
        providerRef: null,
        failureReason: "Payment provider reported success without a reference.",
      },
      at,
    );
  }

  return settleSucceededCharge(paymentId, reservation.id, charge, at);
}
