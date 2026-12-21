import { cn } from "@/lib/utils";
import { formatEgpFromMinor } from "@/lib/money";
import type { StayQuote } from "@/modules/pricing/pricing";
import { formatPercent, formatStayDate } from "@/modules/storefront/format";

export function PriceBreakdown({
  quote,
  className,
}: {
  quote: StayQuote;
  className?: string;
}) {
  const distinctBaseRates = Array.from(
    new Set(quote.nights.map((night) => night.baseRateMinor)),
  );
  const nightlyRateLabel =
    distinctBaseRates.length === 1
      ? formatEgpFromMinor(distinctBaseRates[0])
      : `${formatEgpFromMinor(Math.min(...distinctBaseRates))} – ${formatEgpFromMinor(
          Math.max(...distinctBaseRates),
        )}`;

  return (
    <div className={cn("", className)}>
      <dl className="space-y-3 font-sans text-[0.8125rem] text-ink/80">
        <div className="flex items-baseline justify-between gap-4">
          <dt>Nightly rate</dt>
          <dd className="text-right font-medium text-ink">{nightlyRateLabel}</dd>
        </div>

        <div className="flex items-baseline justify-between gap-4">
          <dt>Nights</dt>
          <dd className="text-right font-medium text-ink">{quote.nights.length}</dd>
        </div>

        <div className="flex items-baseline justify-between gap-4 border-t border-ink/10 pt-3">
          <dt>Subtotal</dt>
          <dd className="text-right font-medium text-ink">
            {formatEgpFromMinor(quote.subtotalMinor)}
          </dd>
        </div>

        {quote.appliedOffer ? (
          <div className="flex items-baseline justify-between gap-4">
            <dt>
              {quote.appliedOffer.name}{" "}
              <span className="text-ink/70">
                ({formatPercent(quote.appliedOffer.discountPercent)})
              </span>
            </dt>
            <dd className="text-right font-medium text-terracotta">
              −{formatEgpFromMinor(quote.discountMinor)}
            </dd>
          </div>
        ) : (
          <div className="flex items-baseline justify-between gap-4">
            <dt>Discount</dt>
            <dd className="text-right text-ink/70">None applied</dd>
          </div>
        )}

        <div className="flex items-baseline justify-between gap-4">
          <dt>Taxes &amp; fees</dt>
          <dd className="text-right text-ink/70">
            {quote.feesMinor === 0 ? "None configured" : formatEgpFromMinor(quote.feesMinor)}
          </dd>
        </div>

        <div className="flex items-baseline justify-between gap-4 border-t border-ink/15 pt-4">
          <dt className="font-sans text-[0.6875rem] font-semibold uppercase tracking-[0.18em] text-deep-sea">
            Total
          </dt>
          <dd className="text-right font-display text-[1.65rem] leading-none font-[380] text-deep-sea">
            {formatEgpFromMinor(quote.totalMinor)}
          </dd>
        </div>

        <div className="flex items-baseline justify-between gap-4 border-t border-ink/10 pt-3">
          <dt>
            Deposit due ({formatPercent(quote.depositRatePercent)})
          </dt>
          <dd className="text-right font-medium text-ink">
            {formatEgpFromMinor(quote.depositDueMinor)}
          </dd>
        </div>
      </dl>

      <details className="mt-5 border-t border-ink/10 pt-4">
        <summary className="cursor-pointer font-sans text-[0.625rem] font-semibold uppercase tracking-[0.18em] text-deep-sea marker:text-terracotta">
          Night-by-night
        </summary>
        <ul className="mt-3 space-y-2">
          {quote.nights.map((night) => (
            <li
              key={night.stayDate}
              className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 font-sans text-[0.75rem] text-ink/70"
            >
              <span>
                {formatStayDate(night.stayDate)}
                {night.rateLabel ? (
                  <span className="text-ink/70"> · {night.rateLabel}</span>
                ) : null}
              </span>
              <span className="text-right">
                {formatEgpFromMinor(night.netRateMinor)}
                {night.discountMinor > 0 ? (
                  <span className="text-ink/70">
                    {" "}
                    (was {formatEgpFromMinor(night.baseRateMinor)})
                  </span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      </details>

      <p className="mt-4 font-sans text-[0.7rem] leading-relaxed text-ink/70">
        Demo payment only. The deposit is calculated on the final total and recorded by a demo
        provider — no real card is charged, and browsing this page creates no reservation.
      </p>
    </div>
  );
}
