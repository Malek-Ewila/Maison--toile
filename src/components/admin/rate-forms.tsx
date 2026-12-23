"use client";

import { useActionState, useId, useState } from "react";
import {
  createRateRuleAction,
  deleteRateRuleAction,
  updateBaseRatesAction,
} from "@/app/staff/admin/actions";
import {
  AdminField,
  AdminFormError,
  RateFields,
  adminInputClass,
  adminSelectClass,
} from "@/components/admin/form-parts";
import { SubmitButton } from "@/components/staff/submit-button";
import { formatEgpInputFromMinor } from "@/lib/money";
import {
  initialStaffActionState,
  type StaffActionState,
} from "@/modules/staff/presentation";

function rateDefaults(baseRates: Record<number, number>) {
  return Object.fromEntries(
    Object.entries(baseRates).map(([guestCount, minor]) => [
      Number(guestCount),
      formatEgpInputFromMinor(minor),
    ]),
  );
}

export function BaseRatesForm({
  roomTypeId,
  roomTypeName,
  maxGuests,
  baseRates,
}: {
  roomTypeId: string;
  roomTypeName: string;
  maxGuests: number;
  baseRates: Record<number, number>;
}) {
  const [state, formAction, pending] = useActionState<StaffActionState, FormData>(
    updateBaseRatesAction,
    initialStaffActionState,
  );

  return (
    <form action={formAction} aria-busy={pending} className="grid gap-4">
      <input type="hidden" name="roomTypeId" value={roomTypeId} />
      <input type="hidden" name="maxGuests" value={maxGuests} />
      <AdminFormError state={state} />
      <RateFields maxGuests={maxGuests} defaults={rateDefaults(baseRates)} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-sans text-[0.72rem] text-ink/55">
          Existing reservation night snapshots for {roomTypeName} stay frozen.
        </p>
        <SubmitButton size="sm" pendingLabel="Saving base rates…">
          Save base matrix
        </SubmitButton>
      </div>
    </form>
  );
}

export function CreateRateRuleForm({
  roomTypes,
}: {
  roomTypes: Array<{ id: string; name: string; maxGuests: number; baseRates: Record<number, number> }>;
}) {
  const prefix = useId().replace(/:/g, "");
  const [roomTypeId, setRoomTypeId] = useState(roomTypes[0]?.id ?? "");
  const selected = roomTypes.find((roomType) => roomType.id === roomTypeId) ?? roomTypes[0];
  const [state, formAction, pending] = useActionState<StaffActionState, FormData>(
    createRateRuleAction,
    initialStaffActionState,
  );

  if (!selected) {
    return null;
  }

  const defaults = rateDefaults(selected.baseRates);

  return (
    <form action={formAction} aria-busy={pending} className="grid gap-5">
      <AdminFormError state={state} />
      <div className="grid gap-4 sm:grid-cols-3">
        <AdminField label="Room type" htmlFor={`${prefix}-room-type`}>
          <select
            id={`${prefix}-room-type`}
            name="roomTypeId"
            required
            value={roomTypeId}
            onChange={(event) => setRoomTypeId(event.target.value)}
            className={adminSelectClass}
          >
            {roomTypes.map((roomType) => (
              <option key={roomType.id} value={roomType.id}>
                {roomType.name} (max {roomType.maxGuests})
              </option>
            ))}
          </select>
        </AdminField>
        <AdminField label="Label" htmlFor={`${prefix}-label`} hint="e.g. New Year week">
          <input
            id={`${prefix}-label`}
            name="label"
            required
            maxLength={120}
            className={adminInputClass}
          />
        </AdminField>
        <AdminField label="Maximum guests" htmlFor={`${prefix}-max-guests`}>
          <input
            id={`${prefix}-max-guests`}
            type="number"
            readOnly
            tabIndex={-1}
            name="maxGuests"
            value={selected.maxGuests}
            className={adminInputClass}
          />
        </AdminField>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <AdminField label="Start date" htmlFor={`${prefix}-start-date`} hint="First night the rule applies (inclusive).">
          <input
            id={`${prefix}-start-date`}
            name="startDate"
            type="date"
            required
            className={adminInputClass}
          />
        </AdminField>
        <AdminField label="End date" htmlFor={`${prefix}-end-date`} hint="Checkout date the rule stops before (exclusive).">
          <input
            id={`${prefix}-end-date`}
            name="endDate"
            type="date"
            required
            className={adminInputClass}
          />
        </AdminField>
      </div>
      <div>
        <p className="font-sans text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-ink/60">
          Date-range matrix (complete for 1..{selected.maxGuests})
        </p>
        <div className="mt-2">
          <RateFields key={selected.id} maxGuests={selected.maxGuests} defaults={defaults} />
        </div>
      </div>
      <div>
        <SubmitButton pendingLabel="Creating rate rule…">Create rate rule</SubmitButton>
      </div>
    </form>
  );
}

export function DeleteRateRuleForm({
  rateRuleId,
  label,
}: {
  rateRuleId: string;
  label: string;
}) {
  const [state, formAction, pending] = useActionState<StaffActionState, FormData>(
    deleteRateRuleAction,
    initialStaffActionState,
  );

  return (
    <form action={formAction} aria-busy={pending} className="inline-flex flex-col items-end gap-1">
      <input type="hidden" name="rateRuleId" value={rateRuleId} />
      <SubmitButton
        variant="secondary"
        size="sm"
        pendingLabel="Deleting…"
        aria-label={`Delete rate rule ${label}`}
      >
        Delete
      </SubmitButton>
      <AdminFormError state={state} />
    </form>
  );
}
