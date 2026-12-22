import Link from "next/link";
import { SiteShell } from "@/components/storefront/site-shell";
import { buttonVariants } from "@/components/ui/button";
import {
  isValidReservationReference,
  normalizeReservationReference,
} from "@/modules/booking/reference";

/**
 * Privacy-preserving gate for booking pages when the signed guest-access
 * cookie is missing, expired or for another reservation. It never reveals
 * whether the reference exists or any reservation details.
 */
export function BookingAccessGate({ reference }: { reference?: string | null }) {
  const normalized = reference ? normalizeReservationReference(reference) : "";
  const lookupHref = isValidReservationReference(normalized)
    ? `/lookup?reference=${encodeURIComponent(normalized)}`
    : "/lookup";

  return (
    <SiteShell>
      <section className="mx-auto max-w-2xl px-6 pb-24 pt-16 lg:px-10 lg:pb-32 lg:pt-24">
        <div className="border-t border-brass/50 pt-8">
          <p className="eyebrow text-terracotta">Private booking</p>
          <h1 className="mt-5 font-display text-[clamp(2.5rem,5vw,4rem)] leading-[1] font-[340] tracking-[-0.03em]">
            Verify to view this booking.
          </h1>
          <p className="mt-6 font-serif text-[1.08rem] leading-[1.78] text-ink/75">
            For your privacy, booking details appear only after we verify the
            reservation reference together with the email address used to book.
            There is no account or password.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link
              href={lookupHref}
              className={buttonVariants({ variant: "primary", size: "lg" })}
            >
              Verify with reference &amp; email
            </Link>
            <Link
              href="/rooms"
              className={buttonVariants({ variant: "secondary", size: "lg" })}
            >
              Browse rooms
            </Link>
          </div>
          <p className="mt-6 max-w-lg font-sans text-[0.75rem] leading-relaxed text-ink/65">
            If you have just created a hold in this browser, your verified access
            is stored for seven days on this device. Otherwise, look up the
            booking again with both details.
          </p>
        </div>
      </section>
    </SiteShell>
  );
}
