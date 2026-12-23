"use client";

import { useActionState, useId } from "react";
import {
  createOfferAction,
  deleteOfferAction,
  setOfferActiveAction,
  updateOfferAction,
} from "@/app/staff/admin/actions";
import {
  AdminCheckbox,
  AdminField,
  AdminFormError,
  adminInputClass,
  adminTextareaClass,
} from "@/components/admin/form-parts";
import { SubmitButton } from "@/components/staff/submit-button";
import type { AdminOffer } from "@/modules/admin/queries";
import {
  initialStaffActionState,
  type StaffActionState,
} from "@/modules/staff/presentation";

export function OfferForm({
  offer,
  roomTypes,
}: {
  offer?: AdminOffer;
  roomTypes: Array<{ id: string; name: string }>;
}) {
  const prefix = useId().replace(/:/g, "");
  const isUpdate = Boolean(offer);
  const [state, formAction, pending] = useActionState<StaffActionState, FormData>(
    isUpdate ? updateOfferAction : createOfferAction,
    initialStaffActionState,
  );

  return (
    <form action={formAction} aria-busy={pending} className="grid gap-5">
      {offer ? <input type="hidden" name="offerId" value={offer.id} /> : null}
      <AdminFormError state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <AdminField label="Offer name" htmlFor={`${prefix}-name`}>
          <input
            id={`${prefix}-name`}
            name="name"
            required
            maxLength={120}
            defaultValue={offer?.name}
            className={adminInputClass}
          />
        </AdminField>
        <AdminField label="Discount percent" htmlFor={`${prefix}-discount`} hint="e.g. 10 or 12.5 (max 100).">
          <input
            id={`${prefix}-discount`}
            name="discountPercent"
            required
            inputMode="decimal"
            pattern="\d+(?:\.\d{1,2})?"
            defaultValue={offer?.discountPercent}
            placeholder="10"
            className={adminInputClass}
          />
        </AdminField>
      </div>
      <AdminField label="Description" htmlFor={`${prefix}-description`}>
        <textarea
          id={`${prefix}-description`}
          name="description"
          rows={2}
          defaultValue={offer?.description ?? ""}
          className={`min-h-20 ${adminTextareaClass}`}
        />
      </AdminField>
      <div className="grid gap-4 sm:grid-cols-3">
        <AdminField label="Minimum nights" htmlFor={`${prefix}-min-nights`}>
          <input
            id={`${prefix}-min-nights`}
            name="minNights"
            type="number"
            min={1}
            step={1}
            required
            defaultValue={offer?.minNights ?? 2}
            className={adminInputClass}
          />
        </AdminField>
        <AdminField label="Valid from" htmlFor={`${prefix}-valid-from`} hint="Check-in date window start.">
          <input
            id={`${prefix}-valid-from`}
            name="validFrom"
            type="date"
            required
            defaultValue={offer?.validFrom}
            className={adminInputClass}
          />
        </AdminField>
        <AdminField label="Valid to" htmlFor={`${prefix}-valid-to`} hint="Check-in date window end (inclusive).">
          <input
            id={`${prefix}-valid-to`}
            name="validTo"
            type="date"
            required
            defaultValue={offer?.validTo}
            className={adminInputClass}
          />
        </AdminField>
      </div>
      <fieldset>
        <legend className="font-sans text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-ink/60">
          Eligible room types (at least one)
        </legend>
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
          {roomTypes.map((roomType) => (
            <label
              key={roomType.id}
              htmlFor={`${prefix}-rt-${roomType.id}`}
              className="inline-flex cursor-pointer items-center gap-2 font-sans text-[0.8rem] text-ink/80"
            >
              <input
                id={`${prefix}-rt-${roomType.id}`}
                type="checkbox"
                name="roomTypeIds"
                value={roomType.id}
                defaultChecked={offer ? offer.roomTypeIds.includes(roomType.id) : false}
                className="h-4 w-4 accent-deep-sea"
              />
              {roomType.name}
            </label>
          ))}
        </div>
      </fieldset>
      <AdminCheckbox
        id={`${prefix}-active`}
        name="active"
        label="Offer is active"
        defaultChecked={offer?.active ?? true}
      />
      <div>
        <SubmitButton pendingLabel={isUpdate ? "Saving offer…" : "Creating offer…"}>
          {isUpdate ? "Save offer" : "Create offer"}
        </SubmitButton>
      </div>
    </form>
  );
}

export function OfferActiveToggle({ offerId, active }: { offerId: string; active: boolean }) {
  const [state, formAction, pending] = useActionState<StaffActionState, FormData>(
    setOfferActiveAction,
    initialStaffActionState,
  );

  return (
    <form action={formAction} aria-busy={pending} className="inline-flex flex-col gap-1">
      <input type="hidden" name="offerId" value={offerId} />
      <input type="hidden" name="active" value={active ? "false" : "true"} />
      <SubmitButton
        variant={active ? "secondary" : "primary"}
        size="sm"
        pendingLabel={active ? "Deactivating…" : "Activating…"}
      >
        {active ? "Deactivate" : "Activate"}
      </SubmitButton>
      <AdminFormError state={state} />
    </form>
  );
}

export function DeleteOfferForm({ offerId, name }: { offerId: string; name: string }) {
  const [state, formAction, pending] = useActionState<StaffActionState, FormData>(
    deleteOfferAction,
    initialStaffActionState,
  );

  return (
    <form action={formAction} aria-busy={pending} className="inline-flex flex-col gap-1">
      <input type="hidden" name="offerId" value={offerId} />
      <SubmitButton
        variant="secondary"
        size="sm"
        pendingLabel="Deleting…"
        aria-label={`Delete offer ${name}`}
      >
        Delete
      </SubmitButton>
      <AdminFormError state={state} />
    </form>
  );
}
