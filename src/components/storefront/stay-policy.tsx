import { cn } from "@/lib/utils";
import { formatEgpFromMinor } from "@/lib/money";
import { formatPercent } from "@/modules/storefront/format";
import type {
  BookingSettings,
  CancellationPolicy,
} from "@/modules/settings/booking-policy";

export function StayPolicy({
  settings,
  policy,
  className,
}: {
  settings: BookingSettings;
  policy: CancellationPolicy;
  className?: string;
}) {
  return (
    <section aria-labelledby="policy-heading" className={cn("", className)}>
      <p className="eyebrow text-terracotta">Before you book</p>
      <h2
        id="policy-heading"
        className="mt-4 font-display text-[clamp(2rem,3.4vw,2.8rem)] leading-[1.06] font-[340] tracking-[-0.025em]"
      >
        The practical details.
      </h2>

      <div className="mt-9 grid gap-10 md:grid-cols-2">
        <div className="border-t border-ink/10 pt-6">
          <h3 className="font-display text-[1.35rem] leading-tight font-[380] tracking-[-0.015em]">
            Cancellation
          </h3>
          <p className="mt-4 font-serif text-[1rem] leading-[1.72] text-ink/75">
            {policy.notice}
          </p>

          {policy.deadlineHoursBeforeCheckIn !== null ||
          policy.refundPercentBeforeDeadline !== null ? (
            <>
              <dl className="mt-5 space-y-2 border-l border-brass pl-4 font-sans text-[0.8125rem] text-ink/75">
                <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
                  <dt>Review deadline</dt>
                  <dd className="font-medium text-ink">
                    {policy.deadlineHoursBeforeCheckIn !== null
                      ? `${policy.deadlineHoursBeforeCheckIn} hours before check-in`
                      : "Not configured"}
                  </dd>
                </div>
                <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
                  <dt>Refund share before deadline</dt>
                  <dd className="font-medium text-ink">
                    {policy.refundPercentBeforeDeadline !== null
                      ? formatPercent(policy.refundPercentBeforeDeadline)
                      : "Not configured"}
                  </dd>
                </div>
              </dl>
              <p className="mt-3 font-sans text-[0.75rem] leading-relaxed text-ink/70">
                These are review criteria only. Every request is confirmed in writing, and any
                refund is recorded rather than processed automatically.
              </p>
            </>
          ) : (
            <p className="mt-4 font-sans text-[0.75rem] leading-relaxed text-ink/70">
              No fixed deadline or refund percentage is configured; every request is reviewed
              individually.
            </p>
          )}
        </div>

        <div className="border-t border-ink/10 pt-6">
          <h3 className="font-display text-[1.35rem] leading-tight font-[380] tracking-[-0.015em]">
            Payment &amp; holding
          </h3>
          <ul className="mt-4 space-y-3 font-serif text-[1rem] leading-[1.65] text-ink/75">
            <li>
              A {formatPercent(settings.depositRatePercent)} deposit is calculated on the final
              total.
            </li>
            <li>
              Rooms are held for {settings.holdMinutes} minutes while payment is completed.
            </li>
            <li>
              {settings.taxesAndFeesEnabled
                ? `Taxes and fees of ${formatEgpFromMinor(settings.feesMinor)} are added to the total.`
                : "No taxes or fees are added to the total."}
            </li>
            <li>
              {settings.autoConfirmOnline
                ? "Online bookings confirm automatically after a successful demo deposit."
                : "Online bookings are reviewed by staff before confirmation."}
            </li>
          </ul>

          <p className="mt-5 border-l-2 border-brass bg-paper-deep px-4 py-3 font-sans text-[0.75rem] leading-relaxed text-ink/75">
            Demo payments only. This prototype uses a simulated payment provider — no real card
            is charged.
          </p>
        </div>
      </div>
    </section>
  );
}
