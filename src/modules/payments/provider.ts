/**
 * Provider-agnostic payment boundary.
 *
 * The booking kernel only depends on this interface. The Day 2 build ships a
 * demo adapter; a real gateway can implement the same contract later without
 * changing hold settlement logic.
 */
export type PaymentChargeRequest = {
  paymentId: string;
  reservationId: string;
  amountMinor: number;
  currency: "EGP";
  idempotencyKey: string;
  metadata?: Record<string, unknown> | null;
};

export type PaymentChargeResult =
  | {
      status: "succeeded";
      providerRef: string;
    }
  | {
      status: "failed";
      providerRef?: string | null;
      failureReason: string;
    }
  | {
      status: "pending";
      providerRef?: string | null;
    };

export interface PaymentProvider {
  /** Short provider identifier stored on payments.provider (max 32 chars). */
  readonly id: string;
  charge(request: PaymentChargeRequest): Promise<PaymentChargeResult>;
}
