import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { requireAdmin } from "@/lib/staff-session";
import { loadAdminInventory, loadAdminRoomBlocks } from "@/modules/admin/queries";
import { listActivityLog } from "@/modules/admin/reports";
import { auditActionLabel } from "@/modules/staff/presentation";
import { formatStayRange } from "@/modules/storefront/format";

export const metadata: Metadata = {
  title: "Administration",
  description: "Maison Étoile administration — rooms, rates, offers, blocks, reports and activity.",
};

export const dynamic = "force-dynamic";

function when(value: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(value);
}

const adminAreas = [
  {
    number: "01",
    title: "Rooms & room types",
    body: "Maintain room types, occupancy matrices, amenities and the physical sellable rooms.",
    href: "/staff/admin/rooms",
  },
  {
    number: "02",
    title: "Room blocks",
    body: "Close a room for maintenance or owner use without ever touching an existing reservation.",
    href: "/staff/admin/blocks",
  },
  {
    number: "03",
    title: "Base rates & rate rules",
    body: "Edit exact-guest-count base matrices and non-overlapping seasonal date-range rules.",
    href: "/staff/admin/rates",
  },
  {
    number: "04",
    title: "Offers",
    body: "Create single percentage offers with minimum nights, a stay window and eligible room types.",
    href: "/staff/admin/offers",
  },
  {
    number: "05",
    title: "Stay-date reports",
    body: "Booked room-nights, occupancy and net room revenue distributed across stay dates.",
    href: "/staff/admin/reports",
  },
  {
    number: "06",
    title: "Activity log",
    body: "Every staff and system mutation with actor attribution and historical metadata.",
    href: "/staff/admin/activity",
  },
];

export default async function StaffAdminPage() {
  const [{ user }, inventory, blocks, recentActivity] = await Promise.all([
    requireAdmin(),
    loadAdminInventory(),
    loadAdminRoomBlocks(),
    listActivityLog({ limit: 6 }),
  ]);

  const activeRoomTypes = inventory.roomTypes.filter((type) => type.active).length;
  const activeRooms = inventory.rooms.filter((room) => room.active).length;
  const activeOffers = inventory.offers.filter((offer) => offer.active).length;

  return (
    <div className="mx-auto max-w-6xl px-6 py-10 lg:py-14">
      <div className="grid gap-10 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <p className="eyebrow text-terracotta">Administration · Signed in as {user.name}</p>
          <h1 className="mt-5 font-display text-[clamp(2.5rem,5vw,4rem)] leading-[1.02] font-[340] tracking-[-0.03em]">
            Behind the{" "}
            <span className="script-accent inline-block pb-2 text-[1.05em] leading-[0.82] font-normal text-terracotta">
              house.
            </span>
          </h1>
          <p className="mt-5 max-w-xl font-serif text-[1.08rem] leading-[1.76] text-ink/75">
            Inventory, pricing and reporting controls for Maison Étoile. Changes here never rewrite
            historical reservation snapshots, and every mutation is authorised on the server and
            recorded in the activity log.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Badge tone="terracotta">Administrator only</Badge>
            <span className="font-sans text-[0.72rem] text-ink/55">{user.email}</span>
            <Link href="/staff" className={buttonVariants({ variant: "secondary", size: "sm" })}>
              Front desk
            </Link>
          </div>
        </div>

        <aside className="lg:col-span-5">
          <div className="rounded-t-[4rem] rounded-b-2xl border border-brass/35 bg-paper-deep/60 p-6 sm:p-7">
            <p className="eyebrow text-terracotta">At a glance</p>
            <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-5">
              <div>
                <dt className="font-sans text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-ink/50">
                  Room types
                </dt>
                <dd className="mt-1 font-display text-[2rem] leading-none font-[380]">
                  {activeRoomTypes}
                  <span className="font-sans text-[0.75rem] text-ink/45"> / {inventory.roomTypes.length} active</span>
                </dd>
              </div>
              <div>
                <dt className="font-sans text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-ink/50">
                  Physical rooms
                </dt>
                <dd className="mt-1 font-display text-[2rem] leading-none font-[380]">
                  {activeRooms}
                  <span className="font-sans text-[0.75rem] text-ink/45"> / {inventory.rooms.length} active</span>
                </dd>
              </div>
              <div>
                <dt className="font-sans text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-ink/50">
                  Rate rules
                </dt>
                <dd className="mt-1 font-display text-[2rem] leading-none font-[380]">
                  {inventory.rateRules.length}
                </dd>
              </div>
              <div>
                <dt className="font-sans text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-ink/50">
                  Active offers
                </dt>
                <dd className="mt-1 font-display text-[2rem] leading-none font-[380]">
                  {activeOffers}
                  <span className="font-sans text-[0.75rem] text-ink/45"> / {inventory.offers.length} total</span>
                </dd>
              </div>
              <div>
                <dt className="font-sans text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-ink/50">
                  Live blocks
                </dt>
                <dd className="mt-1 font-display text-[2rem] leading-none font-[380]">
                  {blocks.length}
                </dd>
              </div>
            </dl>
          </div>
        </aside>
      </div>

      <section aria-labelledby="admin-areas" className="mt-14">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-ink/10 pb-5">
          <div>
            <p className="eyebrow text-terracotta">Control rooms</p>
            <h2
              id="admin-areas"
              className="mt-2 font-display text-[2rem] leading-none font-[350] tracking-[-0.02em]"
            >
              Administrative areas
            </h2>
          </div>
          <p className="max-w-sm font-serif text-[0.95rem] leading-[1.65] text-ink/60">
            Every screen below is guarded by <code className="font-sans text-[0.82em]">requireAdmin()</code>{" "}
            and re-checked inside each service transaction.
          </p>
        </div>

        <ul className="mt-7 grid gap-x-8 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
          {adminAreas.map((area) => (
            <li key={area.number} className="border-t border-ink/10 pt-5">
              <div className="flex items-center justify-between gap-4">
                <span className="script-accent text-3xl leading-none text-terracotta">{area.number}</span>
                <Link
                  href={area.href}
                  className="font-sans text-[0.66rem] font-semibold uppercase tracking-[0.16em] text-deep-sea underline-offset-4 hover:text-terracotta hover:underline"
                >
                  Open →
                </Link>
              </div>
              <h3 className="mt-3 font-display text-[1.4rem] leading-tight font-[380] tracking-[-0.015em]">
                {area.title}
              </h3>
              <p className="mt-2.5 font-serif text-[0.98rem] leading-[1.66] text-ink/70">{area.body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="recent-activity" className="mt-14">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-ink/10 pb-4">
          <div>
            <p className="eyebrow text-terracotta">Audit trail</p>
            <h2 id="recent-activity" className="mt-2 font-display text-[1.8rem] leading-none font-[360]">
              Latest activity
            </h2>
          </div>
          <Link
            href="/staff/admin/activity"
            className="font-sans text-[0.68rem] font-semibold uppercase tracking-[0.18em] text-deep-sea underline-offset-4 hover:text-terracotta hover:underline"
          >
            Full activity log →
          </Link>
        </div>
        {recentActivity.length === 0 ? (
          <p className="mt-4 font-serif text-[0.96rem] text-ink/60">No activity has been recorded yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-ink/10">
            {recentActivity.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-sans text-[0.78rem] font-medium text-ink">
                    {auditActionLabel(entry.action)}
                  </p>
                  <p className="mt-0.5 font-sans text-[0.72rem] leading-relaxed text-ink/60">
                    {entry.summary ?? "No summary recorded."}
                  </p>
                </div>
                <p className="shrink-0 font-sans text-[0.68rem] text-ink/50">
                  {entry.actorName ?? entry.actorType} · {when(entry.createdAt)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {blocks.length > 0 ? (
        <section aria-labelledby="active-blocks" className="mt-14">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-ink/10 pb-4">
            <div>
              <p className="eyebrow text-terracotta">Out of order</p>
              <h2 id="active-blocks" className="mt-2 font-display text-[1.8rem] leading-none font-[360]">
                Current room blocks
              </h2>
            </div>
            <Link
              href="/staff/admin/blocks"
              className="font-sans text-[0.68rem] font-semibold uppercase tracking-[0.18em] text-deep-sea underline-offset-4 hover:text-terracotta hover:underline"
            >
              Manage blocks →
            </Link>
          </div>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {blocks.slice(0, 6).map((block) => (
              <li key={block.id} className="border-t border-ink/10 pt-3">
                <p className="font-sans text-[0.8rem] font-medium text-ink">
                  Room {block.roomLabel} · {block.roomTypeName}
                </p>
                <p className="mt-0.5 font-sans text-[0.72rem] text-ink/60">
                  {formatStayRange(block.startDate, block.endDate)} · {block.reason}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
