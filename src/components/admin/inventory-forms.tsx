"use client";

import { useActionState, useId, useState } from "react";
import {
  createRoomAction,
  createRoomTypeAction,
  setRoomActiveAction,
  updateRoomAction,
  updateRoomTypeAction,
} from "@/app/staff/admin/actions";
import {
  AdminCheckbox,
  AdminField,
  AdminFormError,
  RateFields,
  adminInputClass,
  adminSelectClass,
  adminTextareaClass,
} from "@/components/admin/form-parts";
import { SubmitButton } from "@/components/staff/submit-button";
import { formatEgpInputFromMinor } from "@/lib/money";
import {
  initialStaffActionState,
  type StaffActionState,
} from "@/modules/staff/presentation";

export type AdminRoomTypeFormData = {
  id: string;
  name: string;
  slug: string;
  description: string;
  maxGuests: number;
  sortOrder: number;
  amenities: string[];
  active: boolean;
  baseRates: Record<number, number>;
};

export type AdminRoomFormData = {
  id: string;
  roomTypeId: string;
  label: string;
  notes: string | null;
  active: boolean;
};

function rateDefaults(baseRates: Record<number, number>) {
  return Object.fromEntries(
    Object.entries(baseRates).map(([guestCount, minor]) => [
      Number(guestCount),
      formatEgpInputFromMinor(minor),
    ]),
  );
}

function MaxGuestsSelect({
  id,
  value,
  onChange,
}: {
  id: string;
  value: number;
  onChange: (next: number) => void;
}) {
  return (
    <select
      id={id}
      name="maxGuests"
      value={value}
      onChange={(event) => onChange(Number(event.target.value))}
      className={adminSelectClass}
    >
      {Array.from({ length: 20 }, (_, index) => index + 1).map((count) => (
        <option key={count} value={count}>
          {count} guest{count === 1 ? "" : "s"}
        </option>
      ))}
    </select>
  );
}

export function RoomTypeCreateForm() {
  const prefix = useId().replace(/:/g, "");
  const [maxGuests, setMaxGuests] = useState(2);
  const [state, formAction, pending] = useActionState<StaffActionState, FormData>(
    createRoomTypeAction,
    initialStaffActionState,
  );

  return (
    <form action={formAction} aria-busy={pending} className="grid gap-5">
      <AdminFormError state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <AdminField label="Name" htmlFor={`${prefix}-name`}>
          <input id={`${prefix}-name`} name="name" required maxLength={120} className={adminInputClass} />
        </AdminField>
        <AdminField label="Slug" htmlFor={`${prefix}-slug`} hint="Lowercase letters, digits and single hyphens.">
          <input
            id={`${prefix}-slug`}
            name="slug"
            required
            maxLength={120}
            pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
            className={adminInputClass}
          />
        </AdminField>
      </div>
      <AdminField label="Description" htmlFor={`${prefix}-description`}>
        <textarea
          id={`${prefix}-description`}
          name="description"
          required
          rows={2}
          className={adminTextareaClass}
        />
      </AdminField>
      <div className="grid gap-4 sm:grid-cols-2">
        <AdminField label="Maximum guests" htmlFor={`${prefix}-max-guests`}>
          <MaxGuestsSelect id={`${prefix}-max-guests`} value={maxGuests} onChange={setMaxGuests} />
        </AdminField>
        <AdminField label="Sort order" htmlFor={`${prefix}-sort-order`}>
          <input
            id={`${prefix}-sort-order`}
            name="sortOrder"
            type="number"
            min={0}
            step={1}
            defaultValue={0}
            required
            className={adminInputClass}
          />
        </AdminField>
      </div>
      <AdminField label="Amenities" htmlFor={`${prefix}-amenities`} hint="One per line or comma-separated.">
        <textarea id={`${prefix}-amenities`} name="amenities" rows={2} className={adminTextareaClass} />
      </AdminField>
      <div>
        <p className="font-sans text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-ink/60">
          Base rate matrix (complete for 1..{maxGuests})
        </p>
        <div className="mt-2">
          <RateFields maxGuests={maxGuests} />
        </div>
      </div>
      <AdminCheckbox id={`${prefix}-active`} name="active" label="Active and sellable" defaultChecked />
      <div>
        <SubmitButton pendingLabel="Creating room type…">Create room type</SubmitButton>
      </div>
    </form>
  );
}

export function RoomTypeUpdateForm({ roomType }: { roomType: AdminRoomTypeFormData }) {
  const prefix = useId().replace(/:/g, "");
  const [maxGuests, setMaxGuests] = useState(roomType.maxGuests);
  const [state, formAction, pending] = useActionState<StaffActionState, FormData>(
    updateRoomTypeAction,
    initialStaffActionState,
  );
  const defaults = rateDefaults(roomType.baseRates);

  return (
    <form action={formAction} aria-busy={pending} className="grid gap-5">
      <input type="hidden" name="roomTypeId" value={roomType.id} />
      <AdminFormError state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <AdminField label="Name" htmlFor={`${prefix}-name`}>
          <input
            id={`${prefix}-name`}
            name="name"
            required
            maxLength={120}
            defaultValue={roomType.name}
            className={adminInputClass}
          />
        </AdminField>
        <AdminField label="Slug" htmlFor={`${prefix}-slug`} hint="Lowercase letters, digits and single hyphens.">
          <input
            id={`${prefix}-slug`}
            name="slug"
            required
            maxLength={120}
            pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
            defaultValue={roomType.slug}
            className={adminInputClass}
          />
        </AdminField>
      </div>
      <AdminField label="Description" htmlFor={`${prefix}-description`}>
        <textarea
          id={`${prefix}-description`}
          name="description"
          required
          rows={2}
          defaultValue={roomType.description}
          className={adminTextareaClass}
        />
      </AdminField>
      <div className="grid gap-4 sm:grid-cols-2">
        <AdminField
          label="Maximum guests"
          htmlFor={`${prefix}-max-guests`}
          hint="Lowering below an active reservation's guest count is rejected."
        >
          <MaxGuestsSelect id={`${prefix}-max-guests`} value={maxGuests} onChange={setMaxGuests} />
        </AdminField>
        <AdminField label="Sort order" htmlFor={`${prefix}-sort-order`}>
          <input
            id={`${prefix}-sort-order`}
            name="sortOrder"
            type="number"
            min={0}
            step={1}
            defaultValue={roomType.sortOrder}
            required
            className={adminInputClass}
          />
        </AdminField>
      </div>
      <AdminField label="Amenities" htmlFor={`${prefix}-amenities`} hint="One per line or comma-separated.">
        <textarea
          id={`${prefix}-amenities`}
          name="amenities"
          rows={2}
          defaultValue={roomType.amenities.join("\n")}
          className={adminTextareaClass}
        />
      </AdminField>
      <div>
        <p className="font-sans text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-ink/60">
          Base rate matrix (1..{maxGuests})
        </p>
        <div className="mt-2">
          <RateFields maxGuests={maxGuests} defaults={defaults} />
        </div>
      </div>
      <AdminCheckbox
        id={`${prefix}-active`}
        name="active"
        label="Active and sellable"
        defaultChecked={roomType.active}
      />
      <div>
        <SubmitButton pendingLabel="Saving room type…">Save room type</SubmitButton>
      </div>
    </form>
  );
}

export function RoomCreateForm({
  roomTypes,
}: {
  roomTypes: Array<{ id: string; name: string }>;
}) {
  const prefix = useId().replace(/:/g, "");
  const [state, formAction, pending] = useActionState<StaffActionState, FormData>(
    createRoomAction,
    initialStaffActionState,
  );

  return (
    <form action={formAction} aria-busy={pending} className="grid gap-5">
      <AdminFormError state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <AdminField label="Room type" htmlFor={`${prefix}-room-type`}>
          <select id={`${prefix}-room-type`} name="roomTypeId" required className={adminSelectClass}>
            {roomTypes.map((roomType) => (
              <option key={roomType.id} value={roomType.id}>
                {roomType.name}
              </option>
            ))}
          </select>
        </AdminField>
        <AdminField label="Room label" htmlFor={`${prefix}-label`} hint="Unique, e.g. J1 or 204.">
          <input
            id={`${prefix}-label`}
            name="label"
            required
            maxLength={20}
            className={adminInputClass}
          />
        </AdminField>
      </div>
      <AdminField label="Internal notes" htmlFor={`${prefix}-notes`}>
        <textarea id={`${prefix}-notes`} name="notes" rows={2} className={adminTextareaClass} />
      </AdminField>
      <AdminCheckbox id={`${prefix}-active`} name="active" label="Active and sellable" defaultChecked />
      <div>
        <SubmitButton pendingLabel="Adding room…">Add room</SubmitButton>
      </div>
    </form>
  );
}

export function RoomUpdateForm({
  room,
  roomTypes,
}: {
  room: AdminRoomFormData;
  roomTypes: Array<{ id: string; name: string }>;
}) {
  const prefix = useId().replace(/:/g, "");
  const [state, formAction, pending] = useActionState<StaffActionState, FormData>(
    updateRoomAction,
    initialStaffActionState,
  );

  return (
    <form action={formAction} aria-busy={pending} className="grid gap-4">
      <input type="hidden" name="roomId" value={room.id} />
      <AdminFormError state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <AdminField label="Room label" htmlFor={`${prefix}-label`}>
          <input
            id={`${prefix}-label`}
            name="label"
            required
            maxLength={20}
            defaultValue={room.label}
            className={adminInputClass}
          />
        </AdminField>
        <AdminField
          label="Room type"
          htmlFor={`${prefix}-room-type`}
          hint="Type can only change before any reservation or block history."
        >
          <select
            id={`${prefix}-room-type`}
            name="roomTypeId"
            defaultValue={room.roomTypeId}
            className={adminSelectClass}
          >
            {roomTypes.map((roomType) => (
              <option key={roomType.id} value={roomType.id}>
                {roomType.name}
              </option>
            ))}
          </select>
        </AdminField>
      </div>
      <AdminField label="Internal notes" htmlFor={`${prefix}-notes`}>
        <textarea
          id={`${prefix}-notes`}
          name="notes"
          rows={2}
          defaultValue={room.notes ?? ""}
          className={adminTextareaClass}
        />
      </AdminField>
      <AdminCheckbox id={`${prefix}-active`} name="active" label="Active and sellable" defaultChecked={room.active} />
      <div>
        <SubmitButton variant="secondary" size="sm" pendingLabel="Saving room…">
          Save room
        </SubmitButton>
      </div>
    </form>
  );
}

export function RoomActiveToggle({ roomId, active }: { roomId: string; active: boolean }) {
  const [state, formAction, pending] = useActionState<StaffActionState, FormData>(
    setRoomActiveAction,
    initialStaffActionState,
  );

  return (
    <form action={formAction} aria-busy={pending} className="inline-block">
      <input type="hidden" name="roomId" value={roomId} />
      <input type="hidden" name="active" value={active ? "false" : "true"} />
      <SubmitButton
        variant={active ? "secondary" : "primary"}
        size="sm"
        pendingLabel={active ? "Deactivating…" : "Activating…"}
      >
        {active ? "Deactivate room" : "Activate room"}
      </SubmitButton>
      <AdminFormError state={state} />
    </form>
  );
}
