"use client";

import { useId, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { addDaysToStayDate, isValidStayDate } from "@/modules/booking/dates";

type StaySearchFormProps = {
  /** Path the search submits to, e.g. `/rooms` or `/rooms/courtyard-suite`. */
  action: string;
  defaults?: {
    checkIn?: string;
    checkOut?: string;
    guests?: string;
  };
  /** Today's calendar date in the hotel timezone (`Africa/Cairo`). */
  minCheckIn: string;
  maxGuests: number;
  /** `wide` sits in a full-width band; `compact` sits in a narrow side panel. */
  layout?: "wide" | "compact";
  className?: string;
};

/**
 * Reusable stay search. It validates the shape of the query in the browser
 * for immediate feedback, then navigates with ordinary URL parameters. The
 * server re-validates and the booking kernel owns availability and pricing.
 */
export function StaySearchForm({
  action,
  defaults,
  minCheckIn,
  maxGuests,
  layout = "wide",
  className,
}: StaySearchFormProps) {
  const router = useRouter();
  const formId = useId().replace(/:/g, "");
  const checkInId = `${formId}-check-in`;
  const checkOutId = `${formId}-check-out`;
  const guestsId = `${formId}-guests`;
  const helperId = `${formId}-helper`;
  const errorId = `${formId}-error`;

  const safeMaxGuests = Math.max(1, maxGuests);
  const [checkIn, setCheckIn] = useState(defaults?.checkIn ?? "");
  const [checkOut, setCheckOut] = useState(defaults?.checkOut ?? "");
  const [guests, setGuests] = useState(
    defaults?.guests || String(Math.min(2, safeMaxGuests)),
  );
  const [error, setError] = useState<string | null>(null);

  const checkOutMin =
    checkIn && isValidStayDate(checkIn) && checkIn >= minCheckIn
      ? addDaysToStayDate(checkIn, 1)
      : minCheckIn;

  function handleCheckInChange(value: string) {
    setCheckIn(value);
    setError(null);
    if (value && isValidStayDate(value) && (!checkOut || checkOut <= value)) {
      setCheckOut(addDaysToStayDate(value, 1));
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const nextCheckIn = checkIn.trim();
    const nextCheckOut = checkOut.trim();
    const nextGuests = guests.trim();

    if (!nextCheckIn || !nextCheckOut) {
      setError("Choose both a check-in and check-out date.");
      return;
    }
    if (!isValidStayDate(nextCheckIn)) {
      setError("Enter a valid check-in date.");
      return;
    }
    if (!isValidStayDate(nextCheckOut)) {
      setError("Enter a valid check-out date.");
      return;
    }
    if (nextCheckOut <= nextCheckIn) {
      setError("Check-out must be after check-in.");
      return;
    }
    if (nextCheckIn < minCheckIn) {
      setError("Check-in cannot be earlier than today in Cairo.");
      return;
    }
    if (!/^\d+$/.test(nextGuests)) {
      setError("Guests must be a whole number.");
      return;
    }

    const guestCount = Number(nextGuests);
    if (guestCount < 1 || guestCount > safeMaxGuests) {
      setError(
        `Choose between 1 and ${safeMaxGuests} ${safeMaxGuests === 1 ? "guest" : "guests"}.`,
      );
      return;
    }

    setError(null);
    const params = new URLSearchParams({
      checkIn: nextCheckIn,
      checkOut: nextCheckOut,
      guests: String(guestCount),
    });
    router.push(`${action}?${params.toString()}`);
  }

  const labelClass =
    "mb-2 block font-sans text-[0.625rem] font-semibold uppercase tracking-[0.2em] text-ink/70";

  return (
    <form onSubmit={handleSubmit} noValidate className={cn("w-full", className)}>
      <div
        className={cn(
          "grid gap-5 sm:grid-cols-2",
          layout === "wide"
            ? "lg:grid-cols-[1.15fr_1.15fr_0.8fr_auto] lg:items-end"
            : "gap-4",
        )}
      >
        <div>
          <label htmlFor={checkInId} className={labelClass}>
            Check-in
          </label>
          <Input
            id={checkInId}
            name="checkIn"
            type="date"
            value={checkIn}
            min={minCheckIn}
            onChange={(event) => handleCheckInChange(event.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${helperId} ${errorId}` : helperId}
            required
          />
        </div>

        <div>
          <label htmlFor={checkOutId} className={labelClass}>
            Check-out
          </label>
          <Input
            id={checkOutId}
            name="checkOut"
            type="date"
            value={checkOut}
            min={checkOutMin}
            onChange={(event) => {
              setCheckOut(event.target.value);
              setError(null);
            }}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${helperId} ${errorId}` : helperId}
            required
          />
        </div>

        <div>
          <label htmlFor={guestsId} className={labelClass}>
            Guests
          </label>
          <Input
            id={guestsId}
            name="guests"
            type="number"
            inputMode="numeric"
            min={1}
            max={safeMaxGuests}
            step={1}
            value={guests}
            onChange={(event) => {
              setGuests(event.target.value);
              setError(null);
            }}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${helperId} ${errorId}` : helperId}
            required
          />
        </div>

        <div className={layout === "compact" ? "sm:col-span-2" : undefined}>
          <button
            type="submit"
            className={cn(
              buttonVariants({ variant: "primary", size: "lg" }),
              "h-12 w-full",
              layout === "wide" ? "lg:w-auto" : undefined,
            )}
          >
            Check availability
          </button>
        </div>
      </div>

      <p id={helperId} className="mt-4 font-sans text-[0.6875rem] leading-relaxed text-ink/70">
        Rates in EGP · Hotel time is Africa/Cairo · Check-out must be after check-in · Up to{" "}
        {safeMaxGuests} {safeMaxGuests === 1 ? "guest" : "guests"} per room.
      </p>

      {error ? (
        <p
          id={errorId}
          role="alert"
          className="mt-4 border-l-2 border-terracotta bg-terracotta/10 px-4 py-3 font-sans text-[0.8125rem] leading-relaxed text-terracotta"
        >
          {error}
        </p>
      ) : null}
    </form>
  );
}
