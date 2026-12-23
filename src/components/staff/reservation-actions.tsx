"use client";

import { useActionState, useId, useState } from "react";
import {
  checkInAction,
  checkOutAction,
  directCancelAction,
} from "@/app/staff/actions";
import { SubmitButton } from "@/components/staff/submit-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  formatEgpFromMinor,
  formatEgpInputFromMinor,
} from "@/lib/money";
import {
  initialStaffActionState,
  type StaffActionState,
} from "@/modules/staff/presentation";

function ActionError({ state }: { state: StaffActionState }) {
  if (state.status !== "error") {
    return null;
  }
  return (
    <p role="alert" className="mt-2 font-sans text-[0.78rem] leading-relaxed text-terracotta">
      {state.message}
    </p>
  );
}

export function ReservationTransitionActions({
  reservationId,
  status,
}: {
  reservationId: string;
  status: string;
}) {
  const [checkInState, checkInFormAction] = useActionState<StaffActionState, FormData>(
    checkInAction,
    initialStaffActionState,
  );
  const [checkOutState, checkOutFormAction] = useActionState<StaffActionState, FormData>(
    checkOutAction,
    initialStaffActionState,
  );

  if (status !== "confirmed" && status !== "checked_in") {
    return null;
  }

  return (
    <div className="rounded-2xl border border-ink/10 bg-paper p-5">
      <p className="font-sans text-[0.625rem] font-semibold uppercase tracking-[0.2em] text-terracotta">
        Front desk
      </p>
      {status === "confirmed" ? (
        <form action={checkInFormAction} className="mt-3">
          <input type="hidden" name="reservationId" value={reservationId} />
          <p className="font-serif text-[0.96rem] leading-relaxed text-ink/70">
            Check the guest in. Every room-night remains reserved after check-in.
          </p>
          <SubmitButton className="mt-4" pendingLabel="Checking in…">
            Check in guest
          </SubmitButton>
          <ActionError state={checkInState} />
        </form>
      ) : (
        <form action={checkOutFormAction} className="mt-3">
          <input type="hidden" name="reservationId" value={reservationId} />
          <p className="font-serif text-[0.96rem] leading-relaxed text-ink/70">
            Check the guest out. Room-night history and payment records are retained.
          </p>
          <SubmitButton className="mt-4" pendingLabel="Checking out…">
            Check out guest
          </SubmitButton>
          <ActionError state={checkOutState} />
        </form>
      )}
    </div>
  );
}

export function DirectCancelForm({
  reservationId,
  totalMinor,
  disabled,
}: {
  reservationId: string;
  totalMinor: number;
  disabled?: boolean;
}) {
  const groupId = useId().replace(/:/g, "");
  const [staffReason, setStaffReason] = useState("");
  const [refundDecision, setRefundDecision] = useState("none");
  const [refundAmount, setRefundAmount] = useState("");
  const [state, formAction, pending] = useActionState<StaffActionState, FormData>(
    directCancelAction,
    initialStaffActionState,
  );

  if (disabled) {
    return null;
  }

  return (
    <details className="group rounded-2xl border border-terracotta/25 bg-terracotta/5">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta">
        <span>
          <span className="block font-sans text-[0.625rem] font-semibold uppercase tracking-[0.2em] text-terracotta">
            Direct staff action
          </span>
          <span className="mt-1 block font-display text-[1.35rem] leading-tight font-[380]">
            Cancel reservation
          </span>
        </span>
        <span
          aria-hidden="true"
          className="font-sans text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-terracotta"
        >
          Open
        </span>
      </summary>
      <form action={formAction} aria-busy={pending} className="grid gap-4 border-t border-terracotta/20 p-5">
        <input type="hidden" name="reservationId" value={reservationId} />
        <p className="font-sans text-[0.78rem] leading-relaxed text-ink/70">
          Cancels the reservation and releases room-night occupancy. A refund decision of{" "}
          <strong>{formatEgpFromMinor(totalMinor)}</strong> total stay is recorded only; no payment is
          modified or refunded automatically.
        </p>
        <div>
          <label htmlFor={`${groupId}-reason`} className="block font-sans text-[0.625rem] font-semibold uppercase tracking-[0.18em] text-ink/65">
            Staff reason (required)
          </label>
          <Textarea
            id={`${groupId}-reason`}
            name="staffReason"
            required
            maxLength={4000}
            className="mt-1.5"
            value={staffReason}
            onChange={(event) => setStaffReason(event.target.value)}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={`${groupId}-refund-decision`} className="block font-sans text-[0.625rem] font-semibold uppercase tracking-[0.18em] text-ink/65">
              Refund decision
            </label>
            <select
              id={`${groupId}-refund-decision`}
              name="refundDecision"
              required
              value={refundDecision}
              onChange={(event) => {
                const next = event.target.value;
                setRefundDecision(next);
                if (next === "full") {
                  setRefundAmount(formatEgpInputFromMinor(totalMinor));
                } else if (next === "none") {
                  setRefundAmount("");
                }
              }}
              className="mt-1.5 h-12 w-full rounded-none border-0 border-b border-ink/25 bg-transparent px-0 font-sans text-[0.95rem] text-ink focus:border-terracotta focus:outline-2 focus:outline-offset-4 focus:outline-terracotta/50"
            >
              <option value="none">No refund</option>
              <option value="partial">Partial refund</option>
              <option value="full">Full refund</option>
            </select>
          </div>
          <div>
            <label htmlFor={`${groupId}-refund-amount`} className="block font-sans text-[0.625rem] font-semibold uppercase tracking-[0.18em] text-ink/65">
              Refund amount (EGP)
            </label>
            <Input
              id={`${groupId}-refund-amount`}
              name="refundAmount"
              inputMode="decimal"
              required={refundDecision !== "none"}
              disabled={refundDecision === "none"}
              value={refundDecision === "none" ? "0" : refundAmount}
              onChange={(event) => setRefundAmount(event.target.value)}
              className="mt-1.5"
            />
          </div>
        </div>
        {state.status === "error" ? (
          <p role="alert" className="font-sans text-[0.78rem] leading-relaxed text-terracotta">
            {state.message}
          </p>
        ) : null}
        <div>
          <SubmitButton variant="terracotta" pendingLabel="Cancelling…">
            Record cancellation
          </SubmitButton>
        </div>
      </form>
    </details>
  );
}
