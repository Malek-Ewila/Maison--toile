import { describe, expect, it } from "vitest";
import {
  generateReservationReference,
  isValidReservationReference,
} from "@/modules/booking/reference";
import {
  createDemoPaymentProvider,
  DemoPaymentProvider,
} from "@/modules/payments/demo-provider";

describe("reservation reference generation", () => {
  it("generates 12-symbol high-entropy references within the schema limit", () => {
    const references = new Set<string>();
    for (let index = 0; index < 500; index += 1) {
      const reference = generateReservationReference();
      expect(reference).toMatch(/^ME-[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}$/);
      expect(reference.length).toBeLessThanOrEqual(24);
      expect(isValidReservationReference(reference)).toBe(true);
      references.add(reference);
    }
    expect(references.size).toBe(500);
  });

  it("rejects malformed references", () => {
    expect(isValidReservationReference("ME-0000-0000-0000")).toBe(false);
    expect(isValidReservationReference("ME-ABCD")).toBe(false);
    expect(isValidReservationReference("XX-ABCD-EFGH-JKMN")).toBe(false);
  });
});

describe("demo payment adapter", () => {
  it("implements success, failure, pending and thrown-error scenarios", async () => {
    const request = {
      paymentId: "pay-1",
      reservationId: "res-1",
      amountMinor: 25_000,
      currency: "EGP" as const,
      idempotencyKey: "idem-1",
    };

    await expect(createDemoPaymentProvider().charge(request)).resolves.toEqual({
      status: "succeeded",
      providerRef: "demo_pay-1",
    });
    await expect(createDemoPaymentProvider("fail").charge(request)).resolves.toMatchObject({
      status: "failed",
      failureReason: expect.stringContaining("declined"),
    });
    await expect(createDemoPaymentProvider("pending").charge(request)).resolves.toEqual({
      status: "pending",
      providerRef: "demo_pending_pay-1",
    });
    await expect(new DemoPaymentProvider("error").charge(request)).rejects.toThrow(/Demo payment/);
  });
});
