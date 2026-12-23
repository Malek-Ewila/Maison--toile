"use client";

import { useActionState, useId } from "react";
import {
  createRoomBlockAction,
  releaseRoomBlockAction,
} from "@/app/staff/admin/actions";
import {
  AdminField,
  AdminFormError,
  adminInputClass,
  adminSelectClass,
} from "@/components/admin/form-parts";
import { SubmitButton } from "@/components/staff/submit-button";
import {
  initialStaffActionState,
  type StaffActionState,
} from "@/modules/staff/presentation";

export function CreateRoomBlockForm({
  rooms,
}: {
  rooms: Array<{ id: string; label: string; roomTypeName: string; active: boolean }>;
}) {
  const prefix = useId().replace(/:/g, "");
  const [state, formAction, pending] = useActionState<StaffActionState, FormData>(
    createRoomBlockAction,
    initialStaffActionState,
  );
  const selectableRooms = rooms.filter((room) => room.active);

  return (
    <form action={formAction} aria-busy={pending} className="grid gap-5">
      <AdminFormError state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <AdminField label="Room" htmlFor={`${prefix}-room`}>
          <select id={`${prefix}-room`} name="roomId" required className={adminSelectClass}>
            {selectableRooms.map((room) => (
              <option key={room.id} value={room.id}>
                {room.label} · {room.roomTypeName}
              </option>
            ))}
          </select>
        </AdminField>
        <AdminField label="Reason" htmlFor={`${prefix}-reason`} hint="Maintenance, owner use, deep clean…">
          <input
            id={`${prefix}-reason`}
            name="reason"
            required
            maxLength={255}
            className={adminInputClass}
          />
        </AdminField>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <AdminField label="Start date" htmlFor={`${prefix}-start`} hint="First blocked night (inclusive).">
          <input
            id={`${prefix}-start`}
            name="startDate"
            type="date"
            required
            className={adminInputClass}
          />
        </AdminField>
        <AdminField label="End date" htmlFor={`${prefix}-end`} hint="Checkout date the block ends before (exclusive).">
          <input
            id={`${prefix}-end`}
            name="endDate"
            type="date"
            required
            className={adminInputClass}
          />
        </AdminField>
      </div>
      <p className="font-sans text-[0.74rem] leading-relaxed text-ink/55">
        A block writes room-night occupancy rows. It is rejected if any selected night already
        belongs to a reservation or another block; existing reservations are never cancelled or
        moved.
      </p>
      <div>
        <SubmitButton pendingLabel="Blocking room…">Create block</SubmitButton>
      </div>
    </form>
  );
}

export function ReleaseRoomBlockForm({
  blockId,
  roomLabel,
  startDate,
  endDate,
}: {
  blockId: string;
  roomLabel: string;
  startDate: string;
  endDate: string;
}) {
  const [state, formAction, pending] = useActionState<StaffActionState, FormData>(
    releaseRoomBlockAction,
    initialStaffActionState,
  );

  return (
    <form action={formAction} aria-busy={pending} className="inline-flex flex-col items-end gap-1">
      <input type="hidden" name="blockId" value={blockId} />
      <SubmitButton
        variant="secondary"
        size="sm"
        pendingLabel="Releasing…"
        aria-label={`Release block on room ${roomLabel} from ${startDate} to ${endDate}`}
      >
        Release block
      </SubmitButton>
      <AdminFormError state={state} />
    </form>
  );
}
