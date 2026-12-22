"use client";

import Link from "next/link";
import { useActionState, useId } from "react";
import { submitDemoPaymentAction } from "@/app/booking/actions";
import { Button } from "@/components/ui/button";
import { formatEgpFromMinor } from "@/lib/money";
import { cn } from "@/lib/utils";
import {
  DEMO_PAYMENT_SCENARIO_OPTIONS,
  initialGuestPaymentFormState,
  type GuestPaymentFormState,
} from "@/modules/booking/guest-flow-shared";

export function DemoCheckoutForm({
  reference,
  depositDueMinor,
  totalMinor,
  initialAttemptToken,
}: {
  reference: string;
  depositDueMinor: number;
  totalMinor: number;
  initialAttemptToken: string;
}) {
  const groupId = useId().replace(/:/g, "");
  const [state, formAction, pending] = useActionState<GuestPaymentFormState, FormData>(
    submitDemoPaymentAction,
    initialGuestPaymentFormState,
  );

  const attemptToken =
    state.status === "notice" ? state.nextAttemptToken : initialAttemptToken;
  const notice = state.status === "notice" ? state : null;
  const noticeIsPending = notice?.kind === "pending" || notice?.kind === "info";

  return (
    <form
      action={formAction}
      aria-busy={pending}
      className="rounded-2xl border border-ink/10 bg-paper p-5 shadow-[0_24px_60px_-50px_rgba(31,42,42,0.55)] sm:p-6"
    >
      <input type="hidden" name="reference" value={reference} />
      <input type="hidden" name="attemptToken" value={attemptToken} />

      <div className="rounded-xl border border-terracotta/25 bg-terracotta/10 px-4 py-3">
        <p className="eyebrow text-terracotta">Demo checkout</p>
        <p className="mt-2 font-sans text-[0.8125rem] leading-relaxed text-ink/80">
          This is a simulated payment. No card details are collected and no real
          payment is taken. Choose a demo outcome below to test the flow.
        </p>
      </div>

      <div className="mt-5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-ink/10 pb-4">
        <div>
          <p className="font-sans text-[0.625rem] font-semibold uppercase tracking-[0.2em] text-ink/70">
            Deposit due now
          </p>
          <p className="mt-1 font-display text-[2rem] leading-none font-[380] text-deep-sea">
            {formatEgpFromMinor(depositDueMinor)}
          </p>
        </div>
        <p className="font-sans text-[0.75rem] leading-relaxed text-ink/65">
          of {formatEgpFromMinor(totalMinor)} total stay
        </p>
      </div>

      {notice ? (
        <div
          role={noticeIsPending ? "status" : "alert"}
          className={cn(
            "mt-5 border-l-2 px-4 py-3 font-sans text-[0.8125rem] leading-relaxed",
            noticeIsPending
              ? "border-brass bg-brass/10 text-ink"
              : "border-terracotta bg-terracotta/10 text-terracotta",
          )}
        >
          <p>{notice.message}</p>
          {notice.kind === "error" || notice.kind === "validation" ? (
            <p className="mt-2">
              <Link
                href={`/lookup?reference=${encodeURIComponent(reference)}`}
                className="underline decoration-terracotta/40 underline-offset-4 hover:decoration-terracotta"
              >
                Verify this booking
              </Link>
            </p>
          ) : null}
        </div>
      ) : null}

      <fieldset className="mt-5">
        <legend className="font-sans text-[0.625rem] font-semibold uppercase tracking-[0.2em] text-ink/70">
          Demo payment outcome
        </legend>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {DEMO_PAYMENT_SCENARIO_OPTIONS.map((option) => {
            const optionId = `${groupId}-${option.value}`;
            return (
              <label
                key={option.value}
                htmlFor={optionId}
                className="flex cursor-pointer items-start gap-3 rounded-xl border border-ink/15 bg-paper px-3 py-3 transition-colors duration-200 hover:border-ink/30 has-[:checked]:border-deep-sea has-[:checked]:bg-deep-sea/5"
              >
                <input
                  id={optionId}
                  type="radio"
                  name="scenario"
                  value={option.value}
                  defaultChecked={option.value === "succeed"}
                  className="mt-0.5 h-4 w-4 accent-deep-sea"
                  required
                />
                <span>
                  <span className="block font-sans text-[0.8125rem] font-medium text-ink">
                    {option.label}
                  </span>
                  <span className="mt-0.5 block font-sans text-[0.7rem] leading-relaxed text-ink/65">
                    {option.description}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="mt-6 flex flex-col gap-3 border-t border-ink/10 pt-5 sm:flex-row sm:items-center sm:justify-between">
        <Button type="submit" variant="primary" size="lg" disabled={pending} className="w-full sm:w-auto">
          {pending
            ? "Processing demo payment…"
            : `Pay ${formatEgpFromMinor(depositDueMinor)} demo deposit`}
        </Button>
        <p className="font-sans text-[0.7rem] leading-relaxed text-ink/65 sm:max-w-xs">
          Confirmation happens only if the booking kernel settles the payment
          before the hold expires.
        </p>
      </div>

      {pending ? (
        <p role="status" className="mt-3 font-sans text-[0.75rem] leading-relaxed text-ink/70">
          Sending the demo payment to the simulated provider…
        </p>
      ) : null}
    </form>
  );
}
