"use client";

import { useId, type ReactNode } from "react";
import type { StaffActionState } from "@/modules/staff/presentation";

export const adminInputClass =
  "h-10 w-full rounded-none border-0 border-b border-ink/25 bg-transparent px-0 font-sans text-[0.88rem] text-ink placeholder:text-ink/35 transition-colors hover:border-ink/45 focus:border-terracotta focus:outline-2 focus:outline-offset-2 focus:outline-terracotta/50";

export const adminSelectClass =
  "h-10 w-full rounded-none border-0 border-b border-ink/25 bg-transparent px-0 font-sans text-[0.88rem] text-ink focus:border-terracotta focus:outline-2 focus:outline-offset-2 focus:outline-terracotta/50";

export const adminTextareaClass =
  "min-h-20 w-full resize-y rounded-none border-0 border-b border-ink/25 bg-transparent px-0 py-1.5 font-sans text-[0.88rem] leading-relaxed text-ink placeholder:text-ink/35 focus:border-terracotta focus:outline-2 focus:outline-offset-2 focus:outline-terracotta/50";

export function AdminField({
  label,
  htmlFor,
  hint,
  children,
  className,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <label
        htmlFor={htmlFor}
        className="block font-sans text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-ink/60"
      >
        {label}
      </label>
      <div className="mt-1">{children}</div>
      {hint ? (
        <p id={`${htmlFor}-hint`} className="mt-1 font-sans text-[0.66rem] leading-relaxed text-ink/50">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function AdminFormError({ state }: { state: StaffActionState }) {
  if (state.status !== "error") {
    return null;
  }
  return (
    <p
      role="alert"
      className="border-l-2 border-terracotta bg-terracotta/10 px-3 py-2 font-sans text-[0.76rem] leading-relaxed text-terracotta"
    >
      {state.message}
    </p>
  );
}

export function AdminCheckbox({
  name,
  label,
  defaultChecked,
  id,
}: {
  name: string;
  label: string;
  defaultChecked?: boolean;
  id: string;
}) {
  return (
    <label htmlFor={id} className="inline-flex cursor-pointer items-center gap-2 font-sans text-[0.78rem] text-ink/75">
      <input
        id={id}
        type="checkbox"
        name={name}
        value="true"
        defaultChecked={defaultChecked}
        className="h-4 w-4 accent-deep-sea"
      />
      {label}
    </label>
  );
}

export function RateFields({
  maxGuests,
  defaults,
}: {
  maxGuests: number;
  defaults?: Record<number, string>;
}) {
  const groupId = useId().replace(/:/g, "");
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: maxGuests }, (_, index) => index + 1).map((guestCount) => {
        const inputId = `${groupId}-rate-${guestCount}`;
        return (
          <AdminField
            key={guestCount}
            label={`${guestCount} guest${guestCount === 1 ? "" : "s"} (EGP)`}
            htmlFor={inputId}
          >
            <input
              id={inputId}
              name={`rate_${guestCount}`}
              inputMode="decimal"
              required
              defaultValue={defaults ? defaults[guestCount] : undefined}
              placeholder="e.g. 6200"
              className={adminInputClass}
            />
          </AdminField>
        );
      })}
    </div>
  );
}
