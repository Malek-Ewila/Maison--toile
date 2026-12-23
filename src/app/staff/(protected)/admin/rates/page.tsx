import type { Metadata } from "next";
import { AdminPageHeader } from "@/components/admin/page-header";
import {
  BaseRatesForm,
  CreateRateRuleForm,
  DeleteRateRuleForm,
} from "@/components/admin/rate-forms";
import { StaffNotice } from "@/components/staff/staff-notice";
import { formatEgpFromMinor } from "@/lib/money";
import { requireAdmin } from "@/lib/staff-session";
import { loadAdminInventory } from "@/modules/admin/queries";
import { staffNoticeMessage } from "@/modules/staff/presentation";
import { formatStayRange } from "@/modules/storefront/format";

export const metadata: Metadata = {
  title: "Rates & rate rules",
  description: "Edit room-type base rate matrices and non-overlapping date-range rate rules.",
};

export const dynamic = "force-dynamic";

function MatrixSummary({ rates }: { rates: Record<number, number> }) {
  const entries = Object.entries(rates).sort(([a], [b]) => Number(a) - Number(b));
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-1 font-sans text-[0.72rem] text-ink/65">
      {entries.map(([guestCount, minor]) => (
        <span key={guestCount}>
          {guestCount}g <span className="tabular-nums text-ink">{formatEgpFromMinor(minor)}</span>
        </span>
      ))}
    </span>
  );
}

export default async function AdminRatesPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string | string[] }>;
}) {
  const [, params, inventory] = await Promise.all([
    requireAdmin(),
    searchParams,
    loadAdminInventory(),
  ]);
  const noticeCode = typeof params.notice === "string" ? params.notice : null;
  const notice = staffNoticeMessage(noticeCode);
  const roomTypeOptions = inventory.roomTypes.map((type) => ({
    id: type.id,
    name: type.name,
    maxGuests: type.maxGuests,
    baseRates: type.baseRates,
  }));

  return (
    <div className="mx-auto max-w-6xl px-6 py-10 lg:py-14">
      {notice ? <StaffNotice className="mb-6" message={notice} /> : null}
      <AdminPageHeader
        eyebrow="Administration · Pricing"
        title="Base rates &"
        script="rate rules."
        body="Set the complete exact-guest-count base matrix for each room type and add non-overlapping date-range rules. Stored reservation night snapshots stay frozen when prices change."
      />

      <aside className="mt-8 border-l-2 border-brass bg-brass/10 px-4 py-3 font-sans text-[0.78rem] leading-relaxed text-ink/75">
        Rate order: a date-range rule overrides the base matrix for matching nights, then the single
        best eligible offer applies. Offers never stack.
      </aside>

      <section aria-labelledby="base-rates-heading" className="mt-12">
        <div className="border-b border-ink/10 pb-4">
          <p className="eyebrow text-terracotta">Always-on matrix</p>
          <h2 id="base-rates-heading" className="mt-2 font-display text-[1.9rem] leading-none font-[360]">
            Base rates by guest count
          </h2>
        </div>
        <ul className="mt-6 grid gap-5 lg:grid-cols-2">
          {inventory.roomTypes.map((roomType) => (
            <li key={roomType.id} className="rounded-t-[2.5rem] rounded-b-2xl border border-ink/10 bg-paper p-5 sm:p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-display text-[1.45rem] leading-tight font-[380]">
                  {roomType.name}
                </h3>
                <span className="font-sans text-[0.68rem] text-ink/50">
                  Max {roomType.maxGuests} guest{roomType.maxGuests === 1 ? "" : "s"}
                </span>
              </div>
              <div className="mt-2">
                <MatrixSummary rates={roomType.baseRates} />
              </div>
              <div className="mt-4 border-t border-ink/10 pt-4">
                <BaseRatesForm
                  roomTypeId={roomType.id}
                  roomTypeName={roomType.name}
                  maxGuests={roomType.maxGuests}
                  baseRates={roomType.baseRates}
                />
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="rate-rules-heading" className="mt-14">
        <div className="border-b border-ink/10 pb-4">
          <p className="eyebrow text-terracotta">Seasonal overrides</p>
          <h2 id="rate-rules-heading" className="mt-2 font-display text-[1.9rem] leading-none font-[360]">
            Date-range rate rules
          </h2>
        </div>

        {inventory.rateRules.length === 0 ? (
          <div className="mt-5 rounded-2xl border border-dashed border-ink/20 px-6 py-8 text-center">
            <p className="font-display text-[1.25rem] font-[380]">No rate rules yet.</p>
            <p className="mt-1.5 font-serif text-[0.94rem] text-ink/60">
              Every night currently uses the room type&apos;s base matrix.
            </p>
          </div>
        ) : (
          <div className="mt-5 overflow-x-auto rounded-xl border border-ink/10 bg-paper">
            <table className="w-full min-w-[820px] border-collapse text-left font-sans text-[0.78rem]">
              <thead>
                <tr className="border-b border-ink/15 text-[0.6rem] uppercase tracking-[0.14em] text-ink/55">
                  <th scope="col" className="px-4 py-3 font-semibold">Rule</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Room type</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Nights</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Matrix</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/10">
                {inventory.rateRules.map((rule) => (
                  <tr key={rule.id} className="align-top">
                    <td className="px-4 py-4 font-medium text-ink">{rule.label}</td>
                    <td className="px-4 py-4 text-ink/70">{rule.roomTypeName}</td>
                    <td className="px-4 py-4 text-ink/70">
                      {formatStayRange(rule.startDate, rule.endDate)}
                    </td>
                    <td className="px-4 py-4">
                      <MatrixSummary rates={rule.rates} />
                    </td>
                    <td className="px-4 py-4 text-right">
                      <DeleteRateRuleForm rateRuleId={rule.id} label={rule.label} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="create-rule-heading" className="mt-12">
        <div className="rounded-t-[3.5rem] rounded-b-2xl border border-brass/35 bg-paper-deep/55 p-6 sm:p-8">
          <p className="eyebrow text-terracotta">New override</p>
          <h2 id="create-rule-heading" className="mt-2 font-display text-[1.8rem] leading-none font-[360]">
            Create a rate rule
          </h2>
          <p className="mt-2 max-w-2xl font-serif text-[0.96rem] leading-[1.65] text-ink/65">
            Rules are half-open night ranges [start, end). Overlapping ranges for the same room type
            are rejected, including concurrent submissions.
          </p>
          <div className="mt-6">
            <CreateRateRuleForm roomTypes={roomTypeOptions} />
          </div>
        </div>
      </section>
    </div>
  );
}
