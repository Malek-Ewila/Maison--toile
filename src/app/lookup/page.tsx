import type { Metadata } from "next";
import Link from "next/link";
import { LookupForm } from "@/components/booking/lookup-form";
import { SiteShell } from "@/components/storefront/site-shell";
import { buttonVariants } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Find your booking",
  description:
    "Look up a Maison Étoile reservation with your reference and the email used to book.",
  robots: { index: false, follow: false },
};

type LookupPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function LookupPage({ searchParams }: LookupPageProps) {
  const raw = await searchParams;
  const referenceParam =
    typeof raw.reference === "string" ? raw.reference.trim().slice(0, 40) : "";

  return (
    <SiteShell>
      <div className="mx-auto max-w-7xl px-6 pt-10 lg:px-10 lg:pt-14">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 font-sans text-[0.625rem] font-medium uppercase tracking-[0.18em] text-ink/70">
            <li>
              <Link href="/" className="transition-colors hover:text-terracotta">
                Home
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="text-ink/70">
              Find your booking
            </li>
          </ol>
        </nav>
      </div>

      <header className="mx-auto max-w-7xl px-6 pb-10 pt-8 lg:px-10 lg:pb-12">
        <p className="eyebrow text-terracotta">Your reservation</p>
        <h1 className="mt-5 max-w-3xl font-display text-[clamp(2.8rem,5.2vw,4.4rem)] leading-[0.99] font-[340] tracking-[-0.035em]">
          Return to your booking.
        </h1>
        <p className="mt-6 max-w-2xl font-serif text-[1.08rem] leading-[1.78] text-ink/75">
          Whether your room is still on hold, already confirmed or asking for a
          cancellation, enter both details below to open it securely.
        </p>
      </header>

      <div className="mx-auto max-w-7xl px-6 pb-20 lg:px-10 lg:pb-28">
        <div className="grid gap-8 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-7">
            <LookupForm defaultReference={referenceParam} />
          </div>

          <aside className="lg:col-span-5">
            <div className="space-y-5 lg:sticky lg:top-28">
              <section className="rounded-2xl border border-ink/10 bg-paper-deep/50 p-5 sm:p-6">
                <p className="eyebrow text-terracotta">What you need</p>
                <ul className="mt-4 space-y-3 font-serif text-[0.98rem] leading-[1.7] text-ink/75">
                  <li className="border-b border-ink/10 pb-3">
                    <span className="font-sans text-[0.72rem] font-semibold uppercase tracking-[0.16em] text-ink">
                      Reservation reference
                    </span>
                    <br />
                    The <span className="whitespace-nowrap">ME-XXXX-XXXX-XXXX</span> code
                    shown when your hold was created and on the confirmation
                    page.
                  </li>
                  <li className="border-b border-ink/10 pb-3">
                    <span className="font-sans text-[0.72rem] font-semibold uppercase tracking-[0.16em] text-ink">
                      Email used to book
                    </span>
                    <br />
                    The lead guest&apos;s email address, matched exactly apart
                    from capitalisation and surrounding spaces.
                  </li>
                  <li>
                    <span className="font-sans text-[0.72rem] font-semibold uppercase tracking-[0.16em] text-ink">
                      No account or password
                    </span>
                    <br />
                    A successful lookup stores a signed, expiring access cookie
                    for that one reservation on this device.
                  </li>
                </ul>
              </section>

              <section className="rounded-2xl border border-ink/10 bg-paper p-5 sm:p-6">
                <p className="eyebrow text-terracotta">Privacy</p>
                <p className="mt-3 font-serif text-[0.98rem] leading-[1.7] text-ink/75">
                  Booking details are shown only after the reference and email
                  match on the server. If either detail is wrong, the page gives
                  the same message and shows nothing about any reservation.
                </p>
                <Link
                  href="/rooms"
                  className={`${buttonVariants({ variant: "ghost", size: "sm" })} mt-4 px-0`}
                >
                  Browse rooms &amp; suites
                </Link>
              </section>
            </div>
          </aside>
        </div>
      </div>
    </SiteShell>
  );
}
