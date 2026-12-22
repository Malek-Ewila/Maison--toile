"use client";

import { useActionState, useId } from "react";
import { createHoldAction } from "@/app/booking/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  initialGuestHoldFormState,
  type GuestHoldFormState,
} from "@/modules/booking/guest-flow-shared";
import type { StayQuery } from "@/modules/storefront/search";

const labelClass =
  "mb-2 block font-sans text-[0.625rem] font-semibold uppercase tracking-[0.2em] text-ink/70";
const errorClass =
  "mt-2 border-l-2 border-terracotta bg-terracotta/10 px-3 py-2 font-sans text-[0.75rem] leading-relaxed text-terracotta";

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) {
    return null;
  }
  return (
    <p id={id} className={errorClass}>
      {message}
    </p>
  );
}

/**
 * Guest information form for creating a 15-minute hold. Browser validation is
 * only a convenience; the server action and booking kernel validate every
 * field and own availability, capacity, pricing and hold creation.
 */
export function GuestDetailsForm({
  roomSlug,
  query,
  holdMinutes = 15,
}: {
  roomSlug: string;
  query: StayQuery;
  holdMinutes?: number;
}) {
  const formId = useId().replace(/:/g, "");
  const [state, formAction, pending] = useActionState<GuestHoldFormState, FormData>(
    createHoldAction,
    initialGuestHoldFormState,
  );

  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;
  const values = state.status === "error" ? state.values : undefined;

  const idFor = (field: string) => `${formId}-${field}`;
  const errorIdFor = (field: string) => `${formId}-${field}-error`;

  return (
    <form
      action={formAction}
      aria-busy={pending}
      className="rounded-2xl border border-ink/10 bg-paper p-5 shadow-[0_24px_60px_-50px_rgba(31,42,42,0.55)] sm:p-7"
    >
      <input type="hidden" name="roomSlug" value={roomSlug} />
      <input type="hidden" name="checkIn" value={query.checkInDate} />
      <input type="hidden" name="checkOut" value={query.checkOutDate} />
      <input type="hidden" name="guests" value={query.guestCount} />

      <p className="eyebrow text-terracotta">Guest details</p>
      <h2 className="mt-3 font-display text-[clamp(1.8rem,3vw,2.35rem)] leading-[1.05] font-[340] tracking-[-0.025em]">
        Who is staying?
      </h2>
      <p className="mt-3 font-serif text-[1rem] leading-[1.7] text-ink/75">
        We only ask for what the house needs to hold the room. Your details are
        used for this reservation and to verify a lookup later.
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
          <label htmlFor={idFor("guestName")} className={labelClass}>
            Full name
          </label>
          <Input
            id={idFor("guestName")}
            name="guestName"
            type="text"
            autoComplete="name"
            required
            maxLength={200}
            placeholder="e.g. Laila Mansour"
            defaultValue={values?.guestName ?? ""}
            aria-invalid={fieldErrors?.guestName ? true : undefined}
            aria-describedby={fieldErrors?.guestName ? errorIdFor("guestName") : undefined}
          />
          <FieldError id={errorIdFor("guestName")} message={fieldErrors?.guestName} />
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor={idFor("guestEmail")} className={labelClass}>
              Email
            </label>
            <Input
              id={idFor("guestEmail")}
              name="guestEmail"
              type="email"
              autoComplete="email"
              inputMode="email"
              required
              maxLength={254}
              placeholder="you@example.com"
              defaultValue={values?.guestEmail ?? ""}
              aria-invalid={fieldErrors?.guestEmail ? true : undefined}
              aria-describedby={fieldErrors?.guestEmail ? errorIdFor("guestEmail") : undefined}
            />
            <FieldError id={errorIdFor("guestEmail")} message={fieldErrors?.guestEmail} />
            <p className="mt-2 font-sans text-[0.7rem] leading-relaxed text-ink/65">
              Keep this email — it is required with your reference to find the booking.
            </p>
          </div>

          <div>
            <label htmlFor={idFor("guestPhone")} className={labelClass}>
              Phone
            </label>
            <Input
              id={idFor("guestPhone")}
              name="guestPhone"
              type="tel"
              autoComplete="tel"
              inputMode="tel"
              required
              maxLength={32}
              placeholder="+20 100 000 0000"
              defaultValue={values?.guestPhone ?? ""}
              aria-invalid={fieldErrors?.guestPhone ? true : undefined}
              aria-describedby={fieldErrors?.guestPhone ? errorIdFor("guestPhone") : undefined}
            />
            <FieldError id={errorIdFor("guestPhone")} message={fieldErrors?.guestPhone} />
          </div>
        </div>

        <div>
          <label htmlFor={idFor("specialRequests")} className={labelClass}>
            Special requests <span className="normal-case tracking-normal text-ink/50">(optional)</span>
          </label>
          <Textarea
            id={idFor("specialRequests")}
            name="specialRequests"
            rows={4}
            maxLength={4000}
            placeholder="Anything the house should know before you arrive?"
            defaultValue={values?.specialRequests ?? ""}
            aria-invalid={fieldErrors?.specialRequests ? true : undefined}
            aria-describedby={
              fieldErrors?.specialRequests ? errorIdFor("specialRequests") : undefined
            }
          />
          <FieldError id={errorIdFor("specialRequests")} message={fieldErrors?.specialRequests} />
        </div>
      </div>

      <div className="mt-7 flex flex-col gap-3 border-t border-ink/10 pt-5 sm:flex-row sm:items-center sm:justify-between">
        <Button type="submit" variant="primary" size="lg" disabled={pending} className="w-full sm:w-auto">
          {pending ? "Holding your room…" : "Continue to demo checkout"}
        </Button>
        <p className="font-sans text-[0.7rem] leading-relaxed text-ink/65 sm:max-w-xs">
          Continuing creates a {holdMinutes}-minute hold on your room. No payment is taken yet.
        </p>
      </div>

      {pending ? (
        <p role="status" className="mt-3 font-sans text-[0.75rem] leading-relaxed text-ink/70">
          Checking availability and creating your hold…
        </p>
      ) : null}
    </form>
  );
}
