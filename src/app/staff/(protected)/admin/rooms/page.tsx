import type { Metadata } from "next";
import { AdminPageHeader } from "@/components/admin/page-header";
import {
  RoomActiveToggle,
  RoomCreateForm,
  RoomTypeCreateForm,
  RoomTypeUpdateForm,
  RoomUpdateForm,
} from "@/components/admin/inventory-forms";
import { StaffNotice } from "@/components/staff/staff-notice";
import { Badge } from "@/components/ui/badge";
import { formatEgpFromMinor } from "@/lib/money";
import { requireAdmin } from "@/lib/staff-session";
import { loadAdminInventory } from "@/modules/admin/queries";
import { staffNoticeMessage } from "@/modules/staff/presentation";

export const metadata: Metadata = {
  title: "Rooms & room types",
  description: "Maintain room types, occupancy matrices and physical rooms.",
};

export const dynamic = "force-dynamic";

function RateStrip({ rates }: { rates: Record<number, number> }) {
  const entries = Object.entries(rates).sort(([a], [b]) => Number(a) - Number(b));
  if (entries.length === 0) {
    return <span className="font-sans text-[0.72rem] text-ink/45">No matrix yet</span>;
  }
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-1 font-sans text-[0.72rem] text-ink/65">
      {entries.map(([guestCount, minor]) => (
        <span key={guestCount}>
          {guestCount} guest{guestCount === "1" ? "" : "s"}:{" "}
          <span className="tabular-nums text-ink">{formatEgpFromMinor(minor)}</span>
        </span>
      ))}
    </span>
  );
}

export default async function AdminRoomsPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string | string[] }>;
}) {
  const [session, params, inventory] = await Promise.all([
    requireAdmin(),
    searchParams,
    loadAdminInventory(),
  ]);
  void session;
  const noticeCode = typeof params.notice === "string" ? params.notice : null;
  const notice = staffNoticeMessage(noticeCode);
  const roomTypesForSelect = inventory.roomTypes.map((type) => ({ id: type.id, name: type.name }));
  const roomTypeOptionsForRooms = inventory.roomTypes;
  const activeRooms = inventory.rooms.filter((room) => room.active).length;

  return (
    <div className="mx-auto max-w-6xl px-6 py-10 lg:py-14">
      {notice ? <StaffNotice className="mb-6" message={notice} /> : null}
      <AdminPageHeader
        eyebrow="Administration · Inventory"
        title="Rooms &"
        script="room types."
        body="Room types define occupancy limits, amenities and the exact-guest-count base rate matrix. Physical rooms are the sellable units; existing reservation snapshots are never rewritten by edits here."
      />

      <div className="mt-6 flex flex-wrap gap-2 font-sans text-[0.7rem] text-ink/60">
        <Badge tone="sea">{inventory.roomTypes.length} room types</Badge>
        <Badge tone="sage">{activeRooms} / {inventory.rooms.length} active rooms</Badge>
      </div>

      <section aria-labelledby="room-types-heading" className="mt-12">
        <div className="border-b border-ink/10 pb-4">
          <p className="eyebrow text-terracotta">Step 01</p>
          <h2 id="room-types-heading" className="mt-2 font-display text-[1.9rem] leading-none font-[360]">
            Room types
          </h2>
        </div>
        <ul className="mt-6 grid gap-5 lg:grid-cols-2">
          {inventory.roomTypes.map((roomType) => (
            <li key={roomType.id} className="rounded-t-[2.5rem] rounded-b-2xl border border-ink/10 bg-paper p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-[1.6rem] leading-tight font-[380]">
                    {roomType.name}
                  </h3>
                  <p className="mt-0.5 font-sans text-[0.72rem] text-ink/50">
                    /{roomType.slug} · max {roomType.maxGuests} guest{roomType.maxGuests === 1 ? "" : "s"} · {roomType.rooms.length} room{roomType.rooms.length === 1 ? "" : "s"}
                  </p>
                </div>
                <Badge tone={roomType.active ? "sage" : "terracotta"}>
                  {roomType.active ? "Active" : "Inactive"}
                </Badge>
              </div>
              <p className="mt-3 font-serif text-[0.96rem] leading-[1.66] text-ink/72">
                {roomType.description}
              </p>
              {roomType.amenities.length > 0 ? (
                <p className="mt-3 font-sans text-[0.7rem] leading-relaxed text-ink/55">
                  {roomType.amenities.join(" · ")}
                </p>
              ) : null}
              <div className="mt-4 border-t border-ink/10 pt-3">
                <p className="font-sans text-[0.6rem] font-semibold uppercase tracking-[0.14em] text-ink/45">
                  Base rate matrix
                </p>
                <div className="mt-1.5">
                  <RateStrip rates={roomType.baseRates} />
                </div>
              </div>
              {roomType.rooms.length > 0 ? (
                <p className="mt-3 font-sans text-[0.72rem] text-ink/55">
                  Rooms: {roomType.rooms.map((room) => `${room.label}${room.active ? "" : " (inactive)"}`).join(", ")}
                </p>
              ) : null}
              <details className="mt-4 border-t border-ink/10 pt-3">
                <summary className="cursor-pointer font-sans text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-deep-sea focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta">
                  Edit room type
                </summary>
                <div className="mt-4">
                  <RoomTypeUpdateForm roomType={roomType} />
                </div>
              </details>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="add-type-heading" className="mt-12">
        <div className="rounded-t-[3.5rem] rounded-b-2xl border border-brass/35 bg-paper-deep/55 p-6 sm:p-8">
          <p className="eyebrow text-terracotta">New inventory</p>
          <h2 id="add-type-heading" className="mt-2 font-display text-[1.8rem] leading-none font-[360]">
            Create a room type
          </h2>
          <p className="mt-2 max-w-2xl font-serif text-[0.96rem] leading-[1.65] text-ink/65">
            A complete rate matrix is required for every guest count from 1 to the maximum.
          </p>
          <div className="mt-6">
            <RoomTypeCreateForm />
          </div>
        </div>
      </section>

      <section aria-labelledby="physical-rooms-heading" className="mt-14">
        <div className="border-b border-ink/10 pb-4">
          <p className="eyebrow text-terracotta">Sellable units</p>
          <h2 id="physical-rooms-heading" className="mt-2 font-display text-[1.9rem] leading-none font-[360]">
            Physical rooms
          </h2>
        </div>

        <div className="mt-6 overflow-x-auto rounded-xl border border-ink/10 bg-paper">
          <table className="w-full min-w-[780px] border-collapse text-left font-sans text-[0.78rem]">
            <thead>
              <tr className="border-b border-ink/15 text-[0.6rem] uppercase tracking-[0.14em] text-ink/55">
                <th scope="col" className="px-4 py-3 font-semibold">Room</th>
                <th scope="col" className="px-4 py-3 font-semibold">Room type</th>
                <th scope="col" className="px-4 py-3 font-semibold">Status</th>
                <th scope="col" className="px-4 py-3 font-semibold">Notes</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink/10">
              {inventory.rooms.map((room) => (
                <tr key={room.id} className="align-top">
                  <td className="px-4 py-4 font-medium text-ink">{room.label}</td>
                  <td className="px-4 py-4 text-ink/70">{room.roomTypeName}</td>
                  <td className="px-4 py-4">
                    <Badge tone={room.active ? "sage" : "terracotta"}>
                      {room.active ? "Active" : "Inactive"}
                    </Badge>
                  </td>
                  <td className="max-w-xs px-4 py-4 text-ink/65">{room.notes || "—"}</td>
                  <td className="px-4 py-4">
                    <div className="flex flex-col items-end gap-2">
                      <RoomActiveToggle roomId={room.id} active={room.active} />
                      <details className="w-full max-w-md text-left">
                        <summary className="cursor-pointer text-right font-sans text-[0.66rem] font-semibold uppercase tracking-[0.14em] text-deep-sea focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta">
                          Edit room
                        </summary>
                        <div className="mt-3">
                          <RoomUpdateForm room={room} roomTypes={roomTypeOptionsForRooms.map((type) => ({ id: type.id, name: type.name }))} />
                        </div>
                      </details>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="add-room-heading" className="mt-12">
        <div className="rounded-t-[3.5rem] rounded-b-2xl border border-brass/35 bg-paper-deep/55 p-6 sm:p-8">
          <p className="eyebrow text-terracotta">New inventory</p>
          <h2 id="add-room-heading" className="mt-2 font-display text-[1.8rem] leading-none font-[360]">
            Add a physical room
          </h2>
          <p className="mt-2 max-w-2xl font-serif text-[0.96rem] leading-[1.65] text-ink/65">
            Room labels are unique across the property. A room type cannot be changed once the room
            has reservation or block history.
          </p>
          <div className="mt-6">
            <RoomCreateForm roomTypes={roomTypesForSelect} />
          </div>
        </div>
      </section>
    </div>
  );
}
