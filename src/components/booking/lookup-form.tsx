"use client";

import { useActionState, useId } from "react";
import { lookupBookingAction } from "@/app/booking/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  initialGuestLookupFormState,
  type GuestLookupFormState,
} from "@/modules/booking/guest-flow-shared";

const labelClass =
  "mb-2 block font-sans text-[0.625rem] font-semibold uppercase tracking-[0.2em] text-ink/70";
const errorClass =
  "mt-2 border-l-2 border-terracotta bg-terracotta/10 px-3 py-2 font-sans text-[0.75rem] leading-relaxed text-terracotta";

export function LookupForm({
  defaultReference = "",
  defaultEmail = "",
}: {
  defaultReference?: string;
  defaultEmail?: string;
}) {
  const formId = useId().replace(/:/g, "");
  const [state, formAction, pending] = useActionState<GuestLookupFormState, FormData>(
    lookupBookingAction,
    initialGuestLookupFormState,
  );

  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;
  const values = state.status === "error" ? state.values : undefined;
  const referenceId = `${formId}-reference`;
  const emailId = `${formId}-email`;
  const referenceErrorId = `${formId}-reference-error`;
  const emailErrorId = `${formId}-email-error`;

  return (
    <form
      action={formAction}
      aria-busy={pending}
      className="rounded-2xl border border-ink/10 bg-paper p-5 shadow-[0_24px_60px_-50px_rgba(31,42,42,0.55)] sm:p-7"
    >
      <p className="eyebrow text-terracotta">Verified access</p>
      <h2 className="mt-3 font-display text-[clamp(1.8rem,3vw,2.35rem)] leading-[1.05] font-[340] tracking-[-0.025em]">
        Find your booking.
      </h2>
      <p className="mt-3 font-serif text-[1rem] leading-[1.7] text-ink/75">
        Enter the reservation reference and the email address used to book. Both
        must match before any booking details are shown. There is no account or
        password.
      </p>

      {state.status === "error" && state.message ? (
        <div
          role="alert"
          className="mt-5 border-l-2 border-terracotta bg-terracotta/10 px-4 py-3 font-sans text-[0.8125rem] leading-relaxed text-terracotta"
        >
          {state.message}
        </div>
      ) : null}

      <div className="mt-6 grid gap-5">
        <div>
          <label htmlFor={referenceId} className={labelClass}>
            Reservation reference
          </label>
          <Input
            id={referenceId}
            name="reference"
            type="text"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            required
            maxLength={40}
            placeholder="ME-XXXX-XXXX-XXXX"
            defaultValue={values?.reference ?? defaultReference}
            aria-invalid={fieldErrors?.reference ? true : undefined}
            aria-describedby={fieldErrors?.reference ? referenceErrorId : `${formId}-reference-help`}
          />
          {fieldErrors?.reference ? (
            <p id={referenceErrorId} className={errorClass}>
              {fieldErrors.reference}
            </p>
          ) : (
            <p
              id={`${formId}-reference-help`}
              className="mt-2 font-sans text-[0.7rem] leading-relaxed text-ink/65"
            >
              The reference starts with ME- and appears on your confirmation page.
            </p>
          )}
        </div>

        <div>
          <label htmlFor={emailId} className={labelClass}>
            Email used to book
          </label>
          <Input
            id={emailId}
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            required
            maxLength={254}
            placeholder="you@example.com"
            defaultValue={values?.email ?? defaultEmail}
            aria-invalid={fieldErrors?.email ? true : undefined}
            aria-describedby={fieldErrors?.email ? emailErrorId : undefined}
          />
          {fieldErrors?.email ? (
            <p id={emailErrorId} className={errorClass}>
              {fieldErrors.email}
            </p>
          ) : null}
        </div>
      </div>

      <div className="mt-7 flex flex-col gap-3 border-t border-ink/10 pt-5 sm:flex-row sm:items-center sm:justify-between">
        <Button type="submit" variant="primary" size="lg" disabled={pending} className="w-full sm:w-auto">
          {pending ? "Checking details…" : "Find my booking"}
        </Button>
        <p className="font-sans text-[0.7rem] leading-relaxed text-ink/65 sm:max-w-xs">
          For your privacy, we never confirm which of the two details was wrong.
        </p>
      </div>

      {pending ? (
        <p role="status" className="mt-3 font-sans text-[0.75rem] leading-relaxed text-ink/70">
          Verifying your reference and email…
        </p>
      ) : null}
    </form>
  );
}
