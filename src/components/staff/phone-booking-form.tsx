"use client";

import { useActionState, useId, useState, type ReactNode } from "react";
import {
  createPhoneBookingAction,
  modifyReservationAction,
} from "@/app/staff/actions";
import { SubmitButton } from "@/components/staff/submit-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  initialStaffActionState,
  type StaffActionState,
} from "@/modules/staff/presentation";
import type { ModifiableRoomType } from "@/modules/reception/queries";

function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label
        htmlFor={htmlFor}
        className="block font-sans text-[0.625rem] font-semibold uppercase tracking-[0.18em] text-ink/65"
      >
        {label}
      </label>
      <div className="mt-1.5">{children}</div>
      {hint ? (
        <p id={`${htmlFor}-hint`} className="mt-1.5 font-sans text-[0.7rem] leading-relaxed text-ink/55">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

const selectClass =
  "h-12 w-full rounded-none border-0 border-b border-ink/25 bg-transparent px-0 font-sans text-[0.95rem] text-ink transition-colors focus:border-terracotta focus:outline-2 focus:outline-offset-4 focus:outline-terracotta/50";

export function PhoneBookingForm({ inventory }: { inventory: ModifiableRoomType[] }) {
  const groupId = useId().replace(/:/g, "");
  const [state, formAction, pending] = useActionState<StaffActionState, FormData>(
    createPhoneBookingAction,
    initialStaffActionState,
  );

  const activeTypes = inventory.filter((type) => type.active);
  const [roomTypeId, setRoomTypeId] = useState(activeTypes[0]?.id ?? "");
  const [roomId, setRoomId] = useState("");
  const [checkInDate, setCheckInDate] = useState("");
  const [checkOutDate, setCheckOutDate] = useState("");
  const [guestCount, setGuestCount] = useState("1");
  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [specialRequests, setSpecialRequests] = useState("");

  const selectedType = activeTypes.find((type) => type.id === roomTypeId);
  const selectableRooms = selectedType?.rooms.filter((room) => room.active) ?? [];

  return (
    <form action={formAction} aria-busy={pending} className="grid gap-5">
      {state.status === "error" ? (
        <div role="alert" className="border-l-2 border-terracotta bg-terracotta/10 px-4 py-3 font-sans text-[0.8125rem] leading-relaxed text-terracotta">
          {state.message}
        </div>
      ) : null}

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Room type" htmlFor={`${groupId}-room-type`}>
          <select
            id={`${groupId}-room-type`}
            name="roomTypeId"
            required
            value={roomTypeId}
            onChange={(event) => {
              setRoomTypeId(event.target.value);
              setRoomId("");
            }}
            className={selectClass}
          >
            {activeTypes.length === 0 ? <option value="">No active room types</option> : null}
            {activeTypes.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name} · up to {type.maxGuests} guests
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Specific room (optional)"
          htmlFor={`${groupId}-room`}
          hint="Leave blank to assign the first available room of this type."
        >
          <select
            id={`${groupId}-room`}
            name="roomId"
            value={roomId}
            onChange={(event) => setRoomId(event.target.value)}
            className={selectClass}
          >
            <option value="">Auto-assign</option>
            {selectableRooms.map((room) => (
              <option key={room.id} value={room.id}>
                {room.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Check-in" htmlFor={`${groupId}-checkin`}>
          <Input
            id={`${groupId}-checkin`}
            name="checkInDate"
            type="date"
            required
            value={checkInDate}
            onChange={(event) => setCheckInDate(event.target.value)}
          />
        </Field>
        <Field label="Check-out" htmlFor={`${groupId}-checkout`}>
          <Input
            id={`${groupId}-checkout`}
            name="checkOutDate"
            type="date"
            required
            value={checkOutDate}
            onChange={(event) => setCheckOutDate(event.target.value)}
          />
        </Field>
        <Field label="Guests" htmlFor={`${groupId}-guests`}>
          <Input
            id={`${groupId}-guests`}
            name="guestCount"
            type="number"
            inputMode="numeric"
            min={1}
            max={selectedType?.maxGuests ?? 10}
            required
            value={guestCount}
            onChange={(event) => setGuestCount(event.target.value)}
          />
        </Field>
        <Field label="Lead guest name" htmlFor={`${groupId}-name`}>
          <Input
            id={`${groupId}-name`}
            name="guestName"
            required
            autoComplete="off"
            value={guestName}
            onChange={(event) => setGuestName(event.target.value)}
          />
        </Field>
        <Field label="Phone" htmlFor={`${groupId}-phone`}>
          <Input
            id={`${groupId}-phone`}
            name="guestPhone"
            type="tel"
            required
            autoComplete="off"
            value={guestPhone}
            onChange={(event) => setGuestPhone(event.target.value)}
          />
        </Field>
        <Field label="Email (optional)" htmlFor={`${groupId}-email`}>
          <Input
            id={`${groupId}-email`}
            name="guestEmail"
            type="email"
            autoComplete="off"
            value={guestEmail}
            onChange={(event) => setGuestEmail(event.target.value)}
          />
        </Field>
      </div>

      <Field label="Special requests" htmlFor={`${groupId}-requests`}>
        <Textarea
          id={`${groupId}-requests`}
          name="specialRequests"
          maxLength={4000}
          value={specialRequests}
          onChange={(event) => setSpecialRequests(event.target.value)}
        />
      </Field>

      <div className="flex flex-wrap items-center gap-3 border-t border-ink/10 pt-5">
        <SubmitButton pendingLabel="Creating booking…" disabled={activeTypes.length === 0}>
          Create confirmed booking
        </SubmitButton>
        <p className="font-sans text-[0.72rem] leading-relaxed text-ink/60">
          Uses live pricing, room availability and the same occupancy lock as online holds. No
          deposit is taken online.
        </p>
      </div>
    </form>
  );
}

export function ModifyReservationForm({
  reservationId,
  inventory,
  defaults,
}: {
  reservationId: string;
  inventory: ModifiableRoomType[];
  defaults: {
    roomTypeId: string;
    roomId: string;
    checkInDate: string;
    checkOutDate: string;
    guestCount: number;
    guestName: string;
    guestEmail: string;
    guestPhone: string;
    specialRequests: string;
  };
}) {
  const groupId = useId().replace(/:/g, "");
  const [state, formAction, pending] = useActionState<StaffActionState, FormData>(
    modifyReservationAction,
    initialStaffActionState,
  );

  const activeTypes = inventory.filter((type) => type.active || type.id === defaults.roomTypeId);
  const [roomTypeId, setRoomTypeId] = useState(defaults.roomTypeId);
  const [roomId, setRoomId] = useState(defaults.roomId);
  const [checkInDate, setCheckInDate] = useState(defaults.checkInDate);
  const [checkOutDate, setCheckOutDate] = useState(defaults.checkOutDate);
  const [guestCount, setGuestCount] = useState(String(defaults.guestCount));
  const [guestName, setGuestName] = useState(defaults.guestName);
  const [guestEmail, setGuestEmail] = useState(defaults.guestEmail);
  const [guestPhone, setGuestPhone] = useState(defaults.guestPhone);
  const [specialRequests, setSpecialRequests] = useState(defaults.specialRequests);

  const selectedType = activeTypes.find((type) => type.id === roomTypeId);
  const selectableRooms = selectedType?.rooms.filter((room) => room.active) ?? [];

  return (
    <details className="group rounded-2xl border border-ink/10 bg-paper">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta">
        <span>
          <span className="block font-sans text-[0.625rem] font-semibold uppercase tracking-[0.2em] text-terracotta">
            Before check-in
          </span>
          <span className="mt-1 block font-display text-[1.35rem] leading-tight font-[380]">
            Modify reservation
          </span>
        </span>
        <span
          aria-hidden="true"
          className="font-sans text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-deep-sea group-open:hidden"
        >
          Open
        </span>
        <span
          aria-hidden="true"
          className="hidden font-sans text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-deep-sea group-open:inline"
        >
          Close
        </span>
      </summary>

      <form action={formAction} aria-busy={pending} className="grid gap-5 border-t border-ink/10 p-5 sm:p-6">
        <input type="hidden" name="reservationId" value={reservationId} />
        {state.status === "error" ? (
          <div role="alert" className="border-l-2 border-terracotta bg-terracotta/10 px-4 py-3 font-sans text-[0.8125rem] leading-relaxed text-terracotta">
            {state.message}
          </div>
        ) : null}

        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Room type" htmlFor={`${groupId}-room-type`}>
            <select
              id={`${groupId}-room-type`}
              name="roomTypeId"
              required
              value={roomTypeId}
              onChange={(event) => {
                setRoomTypeId(event.target.value);
                setRoomId("");
              }}
              className={selectClass}
            >
              {activeTypes.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name} · up to {type.maxGuests} guests
                </option>
              ))}
            </select>
          </Field>
          <Field label="Room (optional)" htmlFor={`${groupId}-room`} hint="Leave blank to keep the current room when possible, or pick the first free room.">
            <select
              id={`${groupId}-room`}
              name="roomId"
              value={roomId}
              onChange={(event) => setRoomId(event.target.value)}
              className={selectClass}
            >
              <option value="">Auto-select</option>
              {selectableRooms.map((room) => (
                <option key={room.id} value={room.id}>
                  {room.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Check-in" htmlFor={`${groupId}-checkin`}>
            <Input
              id={`${groupId}-checkin`}
              name="checkInDate"
              type="date"
              required
              value={checkInDate}
              onChange={(event) => setCheckInDate(event.target.value)}
            />
          </Field>
          <Field label="Check-out" htmlFor={`${groupId}-checkout`}>
            <Input
              id={`${groupId}-checkout`}
              name="checkOutDate"
              type="date"
              required
              value={checkOutDate}
              onChange={(event) => setCheckOutDate(event.target.value)}
            />
          </Field>
          <Field label="Guests" htmlFor={`${groupId}-guests`}>
            <Input
              id={`${groupId}-guests`}
              name="guestCount"
              type="number"
              inputMode="numeric"
              min={1}
              max={selectedType?.maxGuests ?? 10}
              required
              value={guestCount}
              onChange={(event) => setGuestCount(event.target.value)}
            />
          </Field>
          <Field label="Lead guest name" htmlFor={`${groupId}-name`}>
            <Input
              id={`${groupId}-name`}
              name="guestName"
              required
              value={guestName}
              onChange={(event) => setGuestName(event.target.value)}
            />
          </Field>
          <Field label="Phone" htmlFor={`${groupId}-phone`}>
            <Input
              id={`${groupId}-phone`}
              name="guestPhone"
              type="tel"
              required
              value={guestPhone}
              onChange={(event) => setGuestPhone(event.target.value)}
            />
          </Field>
          <Field label="Email (optional)" htmlFor={`${groupId}-email`}>
            <Input
              id={`${groupId}-email`}
              name="guestEmail"
              type="email"
              value={guestEmail}
              onChange={(event) => setGuestEmail(event.target.value)}
            />
          </Field>
        </div>
        <Field label="Special requests" htmlFor={`${groupId}-requests`}>
          <Textarea
            id={`${groupId}-requests`}
            name="specialRequests"
            maxLength={4000}
            value={specialRequests}
            onChange={(event) => setSpecialRequests(event.target.value)}
          />
        </Field>
        <div className="flex flex-wrap items-center gap-3 border-t border-ink/10 pt-5">
          <SubmitButton pendingLabel="Repricing and saving…">Save changes</SubmitButton>
          <p className="font-sans text-[0.72rem] leading-relaxed text-ink/60">
            Availability is re-checked for every night, the stay is repriced, and old occupancy is
            replaced atomically. Existing payments are preserved.
          </p>
        </div>
      </form>
    </details>
  );
}
