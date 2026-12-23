"use client";

import { useActionState, useId, useState } from "react";
import { reviewCancellationAction } from "@/app/staff/actions";
import { SubmitButton } from "@/components/staff/submit-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatEgpInputFromMinor } from "@/lib/money";
import {
  initialStaffActionState,
  type StaffActionState,
} from "@/modules/staff/presentation";

function ReasonField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className="block font-sans text-[0.625rem] font-semibold uppercase tracking-[0.18em] text-ink/65">
        Staff reason (required)
      </label>
      <Textarea
        id={id}
        name="staffReason"
        required
        maxLength={4000}
        className="mt-1.5 min-h-20"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

function ApproveForm({ requestId, paidMinor }: { requestId: string; paidMinor: number }) {
  const groupId = useId().replace(/:/g, "");
  const [staffReason, setStaffReason] = useState("");
  const [refundDecision, setRefundDecision] = useState("none");
  const [refundAmount, setRefundAmount] = useState("");
  const [state, formAction, pending] = useActionState<StaffActionState, FormData>(
    reviewCancellationAction,
    initialStaffActionState,
  );

  return (
    <form action={formAction} aria-busy={pending} className="mt-4 grid gap-3 border-t border-ink/10 pt-4">
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="decision" value="approve" />
      <ReasonField id={`${groupId}-approve-reason`} value={staffReason} onChange={setStaffReason} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`${groupId}-refund`} className="block font-sans text-[0.625rem] font-semibold uppercase tracking-[0.18em] text-ink/65">
            Refund decision
          </label>
          <select
            id={`${groupId}-refund`}
            name="refundDecision"
            required
            value={refundDecision}
            onChange={(event) => {
              const next = event.target.value;
              setRefundDecision(next);
              if (next === "full") {
                setRefundAmount(formatEgpInputFromMinor(paidMinor));
              } else if (next === "none") {
                setRefundAmount("");
              }
            }}
            className="mt-1.5 h-10 w-full rounded-none border-0 border-b border-ink/25 bg-transparent px-0 font-sans text-[0.88rem] text-ink focus:border-terracotta focus:outline-2 focus:outline-offset-4 focus:outline-terracotta/50"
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
            className="mt-1.5 h-10 text-[0.88rem]"
          />
        </div>
      </div>
      {state.status === "error" ? (
        <p role="alert" className="font-sans text-[0.78rem] leading-relaxed text-terracotta">
          {state.message}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton size="sm" variant="terracotta" pendingLabel="Approving…">
          Approve & release rooms
        </SubmitButton>
        {paidMinor > 0 ? (
          <span className="font-sans text-[0.7rem] text-ink/55">
            Payments recorded as succeeded: EGP {paidMinor / 100}. Refund is record-only.
          </span>
        ) : null}
      </div>
    </form>
  );
}

function DeclineForm({ requestId }: { requestId: string }) {
  const groupId = useId().replace(/:/g, "");
  const [staffReason, setStaffReason] = useState("");
  const [state, formAction, pending] = useActionState<StaffActionState, FormData>(
    reviewCancellationAction,
    initialStaffActionState,
  );

  return (
    <form action={formAction} aria-busy={pending} className="mt-4 grid gap-3 border-t border-ink/10 pt-4">
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="decision" value="decline" />
      <ReasonField id={`${groupId}-decline-reason`} value={staffReason} onChange={setStaffReason} />
      {state.status === "error" ? (
        <p role="alert" className="font-sans text-[0.78rem] leading-relaxed text-terracotta">
          {state.message}
        </p>
      ) : null}
      <div>
        <SubmitButton size="sm" variant="secondary" pendingLabel="Declining…">
          Decline & keep booking
        </SubmitButton>
      </div>
    </form>
  );
}

export function CancellationReviewForm({
  requestId,
  paidMinor,
}: {
  requestId: string;
  paidMinor: number;
}) {
  return (
    <div className="mt-4 grid gap-3">
      <details className="group rounded-xl border border-terracotta/25 bg-terracotta/5">
        <summary className="cursor-pointer list-none px-4 py-3 font-sans text-[0.72rem] font-semibold uppercase tracking-[0.16em] text-terracotta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta">
          Approve cancellation…
        </summary>
        <div className="px-4 pb-4">
          <ApproveForm requestId={requestId} paidMinor={paidMinor} />
        </div>
      </details>
      <details className="group rounded-xl border border-ink/15 bg-paper">
        <summary className="cursor-pointer list-none px-4 py-3 font-sans text-[0.72rem] font-semibold uppercase tracking-[0.16em] text-deep-sea focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta">
          Decline request…
        </summary>
        <div className="px-4 pb-4">
          <DeclineForm requestId={requestId} />
        </div>
      </details>
    </div>
  );
}
