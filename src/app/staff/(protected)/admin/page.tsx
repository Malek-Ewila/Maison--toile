import type { Metadata } from "next";
import Link from "next/link";
import { StarMark } from "@/components/brand-mark";
import { Badge } from "@/components/ui/badge";
import { requireAdmin } from "@/lib/staff-session";

export const metadata: Metadata = {
  title: "Administration",
  description: "Maison Étoile administration — Day 1 foundation.",
};

const adminAreas = [
  { number: "01", title: "Rooms & room types", body: "Maintain the 18 rooms, their types, guest limits and amenities." },
  { number: "02", title: "Room blocks", body: "Close a room for maintenance or owner use without touching reservations." },
  { number: "03", title: "Base rates & rate rules", body: "Edit the exact-guest-count base matrix and non-overlapping seasonal overrides." },
  { number: "04", title: "Offers", body: "Create single percentage offers with minimum nights, a stay window and eligible room types." },
  { number: "05", title: "Reports & activity", body: "Stay-date net room revenue for confirmed and stayed bookings, plus the audit trail." },
];

export default async function StaffAdminPage() {
  const { user } = await requireAdmin();

  return (
    <div className="mx-auto max-w-6xl px-6 py-14 lg:py-20">
      <div className="grid gap-12 lg:grid-cols-12 lg:gap-10">
        <div className="lg:col-span-7">
          <p className="eyebrow text-terracotta">Administration · Administrators only</p>
          <h1 className="mt-5 font-display text-[clamp(2.7rem,5vw,4.4rem)] leading-[1.02] font-[340] tracking-[-0.03em]">
            Behind the{" "}
            <span className="script-accent inline-block pb-2 text-[1.05em] leading-[0.82] font-normal text-terracotta">
              house.
            </span>
          </h1>
          <p className="mt-6 max-w-xl font-serif text-[1.12rem] leading-[1.78] text-ink/75">
            This page proves the administrator guard on the server: receptionists who request
            this route are redirected back to the front desk with an explanation. The
            maintenance screens listed below arrive after the Day 2 booking kernel.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Badge tone="terracotta">Administrator only</Badge>
            <span className="font-sans text-[0.6875rem] uppercase tracking-[0.16em] text-ink/45">
              Signed in as {user.name} · {user.email}
            </span>
          </div>
          <Link
            href="/staff"
            className="mt-9 inline-flex items-center gap-2 font-sans text-[0.6875rem] font-semibold uppercase tracking-[0.2em] text-deep-sea transition-colors hover:text-terracotta"
          >
            <span aria-hidden="true">←</span> Back to the front desk
          </Link>
        </div>

        <aside className="lg:col-span-5">
          <div className="rounded-t-[5rem] rounded-b-xl border border-brass/35 bg-paper-deep/60 p-8">
            <StarMark className="h-6 w-6 text-terracotta" />
            <p className="eyebrow mt-6 text-terracotta">Guard check</p>
            <h2 className="mt-3 font-display text-[1.8rem] leading-[1.15] font-[350]">
              Role verified on the server.
            </h2>
            <p className="mt-4 font-serif text-[1rem] leading-[1.72] text-ink/70">
              <code className="rounded-sm bg-ink/5 px-1.5 py-0.5 font-sans text-[0.8em] text-ink">
                requireAdmin()
              </code>{" "}
              reads the signed session, checks that the account is active and confirms the{" "}
              <code className="rounded-sm bg-ink/5 px-1.5 py-0.5 font-sans text-[0.8em] text-ink">
                admin
              </code>{" "}
              role before this page renders. The same check will guard every administrative
              action.
            </p>
          </div>
        </aside>
      </div>

      <section aria-labelledby="admin-areas" className="mt-20">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-ink/10 pb-5">
          <div>
            <p className="eyebrow text-terracotta">Not built yet</p>
            <h2
              id="admin-areas"
              className="mt-3 font-display text-[2rem] leading-none font-[350] tracking-[-0.02em]"
            >
              Planned administrative areas
            </h2>
          </div>
          <p className="max-w-sm font-serif text-[0.98rem] leading-[1.65] text-ink/60">
            Tables and constraints for all five areas exist in the database today.
          </p>
        </div>

        <ul className="mt-8 grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {adminAreas.map((area) => (
            <li key={area.number} className="border-t border-ink/10 pt-5">
              <div className="flex items-center justify-between gap-4">
                <span className="script-accent text-3xl leading-none text-terracotta">
                  {area.number}
                </span>
                <Badge tone="brass">Planned</Badge>
              </div>
              <h3 className="mt-3 font-display text-[1.4rem] leading-tight font-[380] tracking-[-0.015em]">
                {area.title}
              </h3>
              <p className="mt-2.5 font-serif text-[1rem] leading-[1.68] text-ink/70">
                {area.body}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
