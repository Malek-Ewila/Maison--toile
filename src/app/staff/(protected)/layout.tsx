import Link from "next/link";
import { Wordmark } from "@/components/brand-mark";
import { SignOutButton } from "@/components/staff/sign-out-button";
import { Badge } from "@/components/ui/badge";
import { canAccessAdministration, staffRoleLabels } from "@/lib/roles";
import { requireStaff } from "@/lib/staff-session";

/**
 * Protected staff shell. `requireStaff()` runs on every request in this route
 * group, so every page beneath it is authorized on the server regardless of
 * how the request was routed (subdomain rewrite or `/staff` fallback).
 */
export default async function StaffProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = await requireStaff();
  const isAdmin = canAccessAdministration(user.role);

  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <header className="border-b border-ink/10 bg-paper/95">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-4 px-6 py-5">
          <div className="flex items-center gap-8">
            <Link href="/staff" aria-label="Maison Étoile staff desk" className="shrink-0">
              <Wordmark />
            </Link>
            <nav aria-label="Staff" className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <Link
                href="/staff"
                className="font-sans text-[0.6875rem] font-semibold uppercase tracking-[0.2em] text-deep-sea transition-colors hover:text-terracotta"
              >
                Today
              </Link>
              <Link
                href="/staff/calendar"
                className="font-sans text-[0.6875rem] font-semibold uppercase tracking-[0.2em] text-deep-sea transition-colors hover:text-terracotta"
              >
                Room rack
              </Link>
              <Link
                href="/staff/bookings"
                className="font-sans text-[0.6875rem] font-semibold uppercase tracking-[0.2em] text-deep-sea transition-colors hover:text-terracotta"
              >
                Reservations
              </Link>
              <Link
                href="/staff/cancellations"
                className="font-sans text-[0.6875rem] font-semibold uppercase tracking-[0.2em] text-deep-sea transition-colors hover:text-terracotta"
              >
                Cancellations
              </Link>
              {isAdmin ? (
                <Link
                  href="/staff/admin"
                  className="font-sans text-[0.6875rem] font-semibold uppercase tracking-[0.2em] text-deep-sea transition-colors hover:text-terracotta"
                >
                  Administration
                </Link>
              ) : null}
            </nav>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="text-right">
              <p className="font-sans text-[0.78rem] font-medium leading-tight text-ink">
                {user.name}
              </p>
              <p className="mt-1 font-sans text-[0.625rem] leading-none text-ink/50">
                {user.email}
              </p>
            </div>
            <Badge tone={isAdmin ? "terracotta" : "sea"}>{staffRoleLabels[user.role]}</Badge>
            <SignOutButton />
          </div>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-ink/10">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-6 py-4 font-sans text-[0.625rem] font-medium uppercase tracking-[0.14em] text-ink/45">
          <p>Maison Étoile · Staff desk · Reception operations</p>
          <Link href="/" className="transition-colors hover:text-terracotta">
            Guest website ↗
          </Link>
        </div>
      </footer>
    </div>
  );
}
