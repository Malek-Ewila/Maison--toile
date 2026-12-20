import type {
  PaymentChargeRequest,
  PaymentChargeResult,
  PaymentProvider,
} from "./provider";

export type DemoPaymentScenario = "succeed" | "fail" | "pending" | "error";

/**
 * Deterministic demo payment adapter. No external gateway is contacted.
 * Scenario defaults to success; tests inject other scenarios through the
 * PaymentProvider interface.
 */
export class DemoPaymentProvider implements PaymentProvider {
  readonly id = "demo";

  constructor(private readonly scenario: DemoPaymentScenario = "succeed") {}

  async charge(request: PaymentChargeRequest): Promise<PaymentChargeResult> {
    switch (this.scenario) {
      case "succeed":
        return {
          status: "succeeded",
          providerRef: `demo_${request.paymentId}`,
        };
      case "fail":
        return {
          status: "failed",
          providerRef: `demo_failed_${request.paymentId}`,
          failureReason: "Demo payment was declined.",
        };
      case "pending":
        return {
          status: "pending",
          providerRef: `demo_pending_${request.paymentId}`,
        };
      case "error":
        throw new Error("Demo payment provider error.");
    }
  }
}

export function createDemoPaymentProvider(
  scenario: DemoPaymentScenario = "succeed",
): PaymentProvider {
  return new DemoPaymentProvider(scenario);
}
