import Link from "next/link";
import { requireAdmin } from "@/lib/staff-session";

const adminLinks = [
  { href: "/staff/admin", label: "Overview" },
  { href: "/staff/admin/rooms", label: "Rooms & types" },
  { href: "/staff/admin/blocks", label: "Room blocks" },
  { href: "/staff/admin/rates", label: "Rates" },
  { href: "/staff/admin/offers", label: "Offers" },
  { href: "/staff/admin/reports", label: "Reports" },
  { href: "/staff/admin/activity", label: "Activity" },
];

export default async function StaffAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireAdmin();

  return (
    <div>
      <div className="border-b border-ink/10 bg-paper-deep/45">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-6 py-4">
          <p className="font-sans text-[0.625rem] font-semibold uppercase tracking-[0.2em] text-terracotta">
            Administration
          </p>
          <nav aria-label="Administration sections" className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {adminLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="font-sans text-[0.66rem] font-semibold uppercase tracking-[0.16em] text-deep-sea underline-offset-4 transition-colors hover:text-terracotta hover:underline"
              >
                {link.label}
              </Link>
            ))}
          </nav>
        </div>
      </div>
      {children}
    </div>
  );
}
