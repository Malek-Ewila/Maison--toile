"use client";

import { useActionState, useId } from "react";
import { submitCancellationRequestAction } from "@/app/booking/actions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  initialGuestCancellationFormState,
  type GuestCancellationFormState,
} from "@/modules/booking/guest-flow-shared";

export function CancellationRequestForm({ reference }: { reference: string }) {
  const formId = useId().replace(/:/g, "");
  const [state, formAction, pending] = useActionState<GuestCancellationFormState, FormData>(
    submitCancellationRequestAction,
    initialGuestCancellationFormState,
  );

  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;
  const values = state.status === "error" ? state.values : undefined;
  const reasonId = `${formId}-reason`;
  const reasonErrorId = `${formId}-reason-error`;

  return (
    <form
      action={formAction}
      aria-busy={pending}
      className="rounded-2xl border border-ink/10 bg-paper p-5 shadow-[0_24px_60px_-50px_rgba(31,42,42,0.55)] sm:p-6"
    >
      <input type="hidden" name="reference" value={reference} />

      <p className="eyebrow text-terracotta">Cancellation request</p>
      <h2 className="mt-3 font-display text-[clamp(1.65rem,2.6vw,2.1rem)] leading-[1.06] font-[340] tracking-[-0.025em]">
        Need to change your plans?
      </h2>
      <p className="mt-3 font-serif text-[1rem] leading-[1.7] text-ink/75">
        Tell us why you need to cancel. A cancellation request goes to the front
        desk for review; it does not cancel your reservation or release your
        room immediately.
      </p>

      {state.status === "error" ? (
        <div
          role="alert"
          className="mt-5 border-l-2 border-terracotta bg-terracotta/10 px-4 py-3 font-sans text-[0.8125rem] leading-relaxed text-terracotta"
        >
          {state.message}
        </div>
      ) : null}
      {state.status === "success" ? (
        <div
          role="status"
          className="mt-5 border-l-2 border-sage bg-sage/10 px-4 py-3 font-sans text-[0.8125rem] leading-relaxed text-ink"
        >
          {state.message}
        </div>
      ) : null}

      <div className="mt-5">
        <label
          htmlFor={reasonId}
          className="mb-2 block font-sans text-[0.625rem] font-semibold uppercase tracking-[0.2em] text-ink/70"
        >
          Reason for cancellation
        </label>
        <Textarea
          id={reasonId}
          name="reason"
          rows={4}
          required
          maxLength={4000}
          placeholder="Tell us briefly what changed…"
          defaultValue={values?.reason ?? ""}
          aria-invalid={fieldErrors?.reason ? true : undefined}
          aria-describedby={fieldErrors?.reason ? reasonErrorId : undefined}
        />
        {fieldErrors?.reason ? (
          <p
            id={reasonErrorId}
            className="mt-2 border-l-2 border-terracotta bg-terracotta/10 px-3 py-2 font-sans text-[0.75rem] leading-relaxed text-terracotta"
          >
            {fieldErrors.reason}
          </p>
        ) : null}
      </div>

      <div className="mt-6 flex flex-col gap-3 border-t border-ink/10 pt-5 sm:flex-row sm:items-center sm:justify-between">
        <Button type="submit" variant="secondary" size="md" disabled={pending}>
          {pending ? "Submitting request…" : "Submit cancellation request"}
        </Button>
        <p className="font-sans text-[0.7rem] leading-relaxed text-ink/65 sm:max-w-sm">
          Submitting a request does not cancel the reservation, release
          occupancy or trigger a refund. Any refund is recorded for review only.
        </p>
      </div>

      {pending ? (
        <p role="status" className="mt-3 font-sans text-[0.75rem] leading-relaxed text-ink/70">
          Sending your cancellation request…
        </p>
      ) : null}
    </form>
  );
}
