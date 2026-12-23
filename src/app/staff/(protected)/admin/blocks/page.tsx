import type { Metadata } from "next";
import { CreateRoomBlockForm, ReleaseRoomBlockForm } from "@/components/admin/block-forms";
import { AdminPageHeader } from "@/components/admin/page-header";
import { StaffNotice } from "@/components/staff/staff-notice";
import { requireAdmin } from "@/lib/staff-session";
import { loadAdminInventory, loadAdminRoomBlocks } from "@/modules/admin/queries";
import { staffNoticeMessage } from "@/modules/staff/presentation";
import { formatStayRange } from "@/modules/storefront/format";

export const metadata: Metadata = {
  title: "Room blocks",
  description: "Close physical rooms for maintenance or owner use without touching reservations.",
};

export const dynamic = "force-dynamic";

function when(value: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(value);
}

export default async function AdminBlocksPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string | string[] }>;
}) {
  const [, params, inventory, blocks] = await Promise.all([
    requireAdmin(),
    searchParams,
    loadAdminInventory(),
    loadAdminRoomBlocks(),
  ]);
  const noticeCode = typeof params.notice === "string" ? params.notice : null;
  const notice = staffNoticeMessage(noticeCode);
  const activeRooms = inventory.rooms.filter((room) => room.active);

  return (
    <div className="mx-auto max-w-6xl px-6 py-10 lg:py-14">
      {notice ? <StaffNotice className="mb-6" message={notice} /> : null}
      <AdminPageHeader
        eyebrow="Administration · Availability"
        title="Room"
        script="blocks."
        body="Close a physical room for a night range without cancelling, moving or invalidating any reservation. A block is rejected if any selected night already belongs to a reservation or another block."
      />

      <section aria-labelledby="new-block-heading" className="mt-10">
        <div className="rounded-t-[3.5rem] rounded-b-2xl border border-brass/35 bg-paper-deep/55 p-6 sm:p-8">
          <p className="eyebrow text-terracotta">New closure</p>
          <h2 id="new-block-heading" className="mt-2 font-display text-[1.8rem] leading-none font-[360]">
            Create a room block
          </h2>
          <p className="mt-2 max-w-2xl font-serif text-[0.96rem] leading-[1.65] text-ink/65">
            Blocked nights receive block-owned occupancy rows that keep the same database
            double-booking guarantee as reservations.
          </p>
          <div className="mt-6">
            <CreateRoomBlockForm
              rooms={activeRooms.map((room) => ({
                id: room.id,
                label: room.label,
                roomTypeName: room.roomTypeName,
                active: room.active,
              }))}
            />
          </div>
        </div>
      </section>

      <section aria-labelledby="live-blocks-heading" className="mt-14">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-ink/10 pb-4">
          <div>
            <p className="eyebrow text-terracotta">Currently held</p>
            <h2 id="live-blocks-heading" className="mt-2 font-display text-[1.9rem] leading-none font-[360]">
              Live blocks{" "}
              <span className="font-sans text-[0.8rem] font-medium tracking-normal text-ink/45">
                ({blocks.length})
              </span>
            </h2>
          </div>
          <p className="max-w-sm font-sans text-[0.72rem] leading-relaxed text-ink/50">
            Releasing a block removes only block-owned nights; reservation occupancy is untouched.
          </p>
        </div>

        {blocks.length === 0 ? (
          <div className="mt-5 rounded-2xl border border-dashed border-ink/20 px-6 py-8 text-center">
            <p className="font-display text-[1.25rem] font-[380]">No rooms are blocked.</p>
            <p className="mt-1.5 font-serif text-[0.94rem] text-ink/60">
              Every active room is sellable according to its reservations.
            </p>
          </div>
        ) : (
          <div className="mt-5 overflow-x-auto rounded-xl border border-ink/10 bg-paper">
            <table className="w-full min-w-[820px] border-collapse text-left font-sans text-[0.78rem]">
              <thead>
                <tr className="border-b border-ink/15 text-[0.6rem] uppercase tracking-[0.14em] text-ink/55">
                  <th scope="col" className="px-4 py-3 font-semibold">Room</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Nights</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Reason</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Created by</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/10">
                {blocks.map((block) => (
                  <tr key={block.id} className="align-top">
                    <td className="px-4 py-4">
                      <span className="font-medium text-ink">{block.roomLabel}</span>
                      <span className="mt-0.5 block text-[0.68rem] text-ink/50">
                        {block.roomTypeName}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-ink/70">
                      {formatStayRange(block.startDate, block.endDate)}
                    </td>
                    <td className="max-w-xs px-4 py-4 text-ink/70">{block.reason}</td>
                    <td className="px-4 py-4 text-ink/65">
                      {block.createdByName ?? "—"}
                      <span className="mt-0.5 block text-[0.66rem] text-ink/45">
                        {when(block.createdAt)}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-right">
                      <ReleaseRoomBlockForm
                        blockId={block.id}
                        roomLabel={block.roomLabel}
                        startDate={block.startDate}
                        endDate={block.endDate}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
