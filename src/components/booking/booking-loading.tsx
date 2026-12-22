import { SiteShell } from "@/components/storefront/site-shell";

/** Editorial loading state shared by the guest booking, lookup and checkout routes. */
export function BookingLoading({
  label = "Loading your booking…",
}: {
  label?: string;
}) {
  return (
    <SiteShell>
      <div
        role="status"
        aria-live="polite"
        className="mx-auto max-w-7xl px-6 py-16 lg:px-10 lg:py-24"
      >
        <p className="eyebrow text-terracotta">One moment</p>
        <p className="mt-4 font-display text-[clamp(2rem,4vw,3rem)] leading-[1.05] font-[340] tracking-[-0.025em] text-ink/80">
          {label}
        </p>
        <div
          aria-hidden="true"
          className="mt-8 h-px w-full max-w-md overflow-hidden bg-ink/10"
        >
          <span className="block h-full w-1/3 animate-pulse bg-brass" />
        </div>
      </div>
    </SiteShell>
  );
}
