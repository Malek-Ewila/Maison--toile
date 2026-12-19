import type { Metadata } from "next";
import Link from "next/link";
import { StarMark } from "@/components/brand-mark";
import { Badge } from "@/components/ui/badge";
import { canAccessAdministration, staffRoleLabels } from "@/lib/roles";
import { requireStaff } from "@/lib/staff-session";

export const metadata: Metadata = {
  title: "Front desk",
  description: "Maison Étoile staff desk — Day 1 foundation.",
};

const upcomingModules = [
  {
    number: "01",
    title: "Reservations & arrivals",
    body: "Search by guest reference, take phone bookings, check guests in and out, and re-price staff modifications before arrival.",
  },
  {
    number: "02",
    title: "Availability & room rack",
    body: "See every room-night at a glance. Pending holds release automatically when their fifteen minutes are up.",
  },
  {
    number: "03",
    title: "Cancellation requests",
    body: "Review guest requests with a required reason, then approve with a recorded refund decision or decline.",
  },
  {
    number: "04",
    title: "Guest lookup",
    body: "Guests find a booking with a high-entropy reference and email — no guest accounts, generic errors, short-lived signed cookie.",
  },
];

export default async function StaffHomePage({
  searchParams,
}: {
  searchParams: Promise<{ forbidden?: string | string[] }>;
}) {
  const [{ user }, params] = await Promise.all([requireStaff(), searchParams]);
  const isAdmin = canAccessAdministration(user.role);
  const forbiddenAdmin = params.forbidden === "admin";
  const firstName = user.name.split(" ")[0] ?? user.name;

  return (
    <div className="mx-auto max-w-6xl px-6 py-14 lg:py-20">
      {forbiddenAdmin ? (
        <div
          role="alert"
          className="mb-10 border border-terracotta/30 bg-terracotta/10 px-5 py-4 font-sans text-[0.8125rem] leading-relaxed text-terracotta"
        >
          Administrator access is required for that page. You are signed in as a{" "}
          {staffRoleLabels[user.role].toLowerCase()}.
        </div>
      ) : null}

      <div className="grid gap-12 lg:grid-cols-12 lg:gap-10">
        <div className="lg:col-span-7">
          <p className="eyebrow text-terracotta">Front desk · Day 1</p>
          <h1 className="mt-5 font-display text-[clamp(2.7rem,5vw,4.4rem)] leading-[1.02] font-[340] tracking-[-0.03em]">
            Good to see you,{" "}
            <span className="block">
              {firstName}.{" "}
              <span className="script-accent inline-block pb-2 text-[1.05em] leading-[0.82] font-normal text-terracotta">
                Ahlan wa sahlan.
              </span>
            </span>
          </h1>
          <p className="mt-6 max-w-xl font-serif text-[1.12rem] leading-[1.78] text-ink/75">
            You are signed in to the Day 1 staff shell. Authentication, role-based access and the
            staff subdomain are live. Reservation operations, availability and pricing arrive
            with the Day 2 booking kernel.
          </p>

          <div className="mt-9 flex flex-wrap items-center gap-3">
            <Badge tone="sage">Session verified</Badge>
            <Badge tone={isAdmin ? "terracotta" : "sea"}>{staffRoleLabels[user.role]}</Badge>
            <span className="font-sans text-[0.6875rem] uppercase tracking-[0.16em] text-ink/45">
              {user.email}
            </span>
          </div>
        </div>

        <aside className="lg:col-span-5">
          <div className="relative overflow-hidden rounded-t-[5rem] rounded-b-xl bg-deep-sea p-8 text-paper">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full border border-brass/25"
            />
            <StarMark className="h-6 w-6 text-brass" />
            <p className="eyebrow mt-6 text-brass">Your access</p>
            <h2 className="mt-3 font-display text-[1.8rem] leading-[1.15] font-[350]">
              {isAdmin ? "Administrator" : "Receptionist"}
            </h2>
            <p className="mt-4 font-serif text-[1rem] leading-[1.72] text-paper/75">
              {isAdmin
                ? "Everything a receptionist can do, plus rooms, room blocks, base rates, rate rules, offers, reports and the activity log."
                : "Day-to-day operations and cancellation request processing. Room, rate, offer and reporting tools are limited to administrators."}
            </p>
            <div className="mt-6 border-t border-paper/15 pt-5">
              {isAdmin ? (
                <Link
                  href="/staff/admin"
                  className="inline-flex items-center gap-2 font-sans text-[0.6875rem] font-semibold uppercase tracking-[0.2em] text-paper transition-colors hover:text-brass"
                >
                  Open administration preview
                  <span aria-hidden="true">→</span>
                </Link>
              ) : (
                <p className="font-sans text-[0.7rem] leading-relaxed text-paper/55">
                  Administration pages are restricted to administrators. Visiting one will bring
                  you back here.
                </p>
              )}
            </div>
          </div>
        </aside>
      </div>

      <section aria-labelledby="next-chapters" className="mt-20">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-ink/10 pb-5">
          <div>
            <p className="eyebrow text-terracotta">Not built yet</p>
            <h2
              id="next-chapters"
              className="mt-3 font-display text-[2rem] leading-none font-[350] tracking-[-0.02em]"
            >
              What comes next
            </h2>
          </div>
          <p className="max-w-sm font-serif text-[0.98rem] leading-[1.65] text-ink/60">
            The database schema, seed data and access rules are already in place for each of
            these modules.
          </p>
        </div>

        <ul className="mt-8 grid gap-x-8 gap-y-8 sm:grid-cols-2">
          {upcomingModules.map((module) => (
            <li key={module.number} className="border-t border-ink/10 pt-5">
              <div className="flex items-center justify-between gap-4">
                <span className="script-accent text-3xl leading-none text-terracotta">
                  {module.number}
                </span>
                <Badge tone="brass">Planned</Badge>
              </div>
              <h3 className="mt-3 font-display text-[1.4rem] leading-tight font-[380] tracking-[-0.015em]">
                {module.title}
              </h3>
              <p className="mt-2.5 font-serif text-[1rem] leading-[1.68] text-ink/70">
                {module.body}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
