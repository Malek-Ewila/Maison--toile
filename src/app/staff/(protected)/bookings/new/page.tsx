import type { Metadata } from "next";
import Link from "next/link";
import { PhoneBookingForm } from "@/components/staff/phone-booking-form";
import { requireStaff } from "@/lib/staff-session";
import { loadBookableInventory } from "@/modules/reception/queries";

export const metadata: Metadata = {
  title: "New phone booking",
  description: "Create a staff-confirmed phone booking at Maison Étoile.",
};

export const dynamic = "force-dynamic";

export default async function NewPhoneBookingPage() {
  await requireStaff();
  const inventory = await loadBookableInventory();

  return (
    <div className="mx-auto max-w-4xl px-6 py-10 lg:py-14">
      <Link
        href="/staff/bookings"
        className="font-sans text-[0.68rem] font-semibold uppercase tracking-[0.18em] text-deep-sea transition-colors hover:text-terracotta"
      >
        ← Reservations
      </Link>
      <div className="mt-6">
        <p className="eyebrow text-terracotta">Reception · Phone booking</p>
        <h1 className="mt-4 font-display text-[clamp(2.4rem,4.5vw,3.6rem)] leading-[1.02] font-[340] tracking-[-0.03em]">
          Book by{" "}
          <span className="script-accent inline-block pb-2 text-[1.02em] leading-[0.82] font-normal text-terracotta">
            phone.
          </span>
        </h1>
        <p className="mt-4 max-w-2xl font-serif text-[1.04rem] leading-[1.72] text-ink/70">
          The booking is confirmed immediately without an online deposit. Availability, guest
          capacity, night snapshots and the 15-minute hold rules all use the same booking kernel
          as the website.
        </p>
      </div>

      <div className="mt-8 rounded-t-[3rem] rounded-b-2xl border border-ink/10 bg-paper p-6 shadow-[0_30px_70px_-55px_rgba(31,42,42,0.5)] sm:p-8">
        <PhoneBookingForm inventory={inventory} />
      </div>
    </div>
  );
}
