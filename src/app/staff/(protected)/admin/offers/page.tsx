import type { Metadata } from "next";
import {
  DeleteOfferForm,
  OfferActiveToggle,
  OfferForm,
} from "@/components/admin/offer-forms";
import { AdminPageHeader } from "@/components/admin/page-header";
import { StaffNotice } from "@/components/staff/staff-notice";
import { Badge } from "@/components/ui/badge";
import { requireAdmin } from "@/lib/staff-session";
import { loadAdminInventory } from "@/modules/admin/queries";
import { staffNoticeMessage } from "@/modules/staff/presentation";
import { formatPercent, formatStayRange } from "@/modules/storefront/format";

export const metadata: Metadata = {
  title: "Offers",
  description: "Create single percentage offers with minimum nights, stay window and eligible room types.",
};

export const dynamic = "force-dynamic";

export default async function AdminOffersPage({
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
  const roomTypes = inventory.roomTypes.map((type) => ({ id: type.id, name: type.name }));

  return (
    <div className="mx-auto max-w-6xl px-6 py-10 lg:py-14">
      {notice ? <StaffNotice className="mb-6" message={notice} /> : null}
      <AdminPageHeader
        eyebrow="Administration · Offers"
        title="Single best"
        script="offer."
        body="Create percentage offers tied to room types, a minimum night count and a check-in window. Only the single best eligible offer applies to a stay; offers never stack, and booked reservations keep their original offer snapshots."
      />

      <section aria-labelledby="create-offer-heading" className="mt-10">
        <div className="rounded-t-[3.5rem] rounded-b-2xl border border-brass/35 bg-paper-deep/55 p-6 sm:p-8">
          <p className="eyebrow text-terracotta">New offer</p>
          <h2 id="create-offer-heading" className="mt-2 font-display text-[1.8rem] leading-none font-[360]">
            Create an offer
          </h2>
          <div className="mt-6">
            <OfferForm roomTypes={roomTypes} />
          </div>
        </div>
      </section>

      <section aria-labelledby="offers-heading" className="mt-14">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-ink/10 pb-4">
          <div>
            <p className="eyebrow text-terracotta">Configured offers</p>
            <h2 id="offers-heading" className="mt-2 font-display text-[1.9rem] leading-none font-[360]">
              Offers{" "}
              <span className="font-sans text-[0.8rem] font-medium tracking-normal text-ink/45">
                ({inventory.offers.length})
              </span>
            </h2>
          </div>
        </div>

        {inventory.offers.length === 0 ? (
          <div className="mt-5 rounded-2xl border border-dashed border-ink/20 px-6 py-8 text-center">
            <p className="font-display text-[1.25rem] font-[380]">No offers configured.</p>
            <p className="mt-1.5 font-serif text-[0.94rem] text-ink/60">
              Stays are priced from the room type matrix and date-range rules alone.
            </p>
          </div>
        ) : (
          <ul className="mt-6 grid gap-5 lg:grid-cols-2">
            {inventory.offers.map((offer) => (
              <li key={offer.id} className="rounded-t-[2.5rem] rounded-b-2xl border border-ink/10 bg-paper p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-[1.5rem] leading-tight font-[380]">
                      {offer.name}
                    </h3>
                    <p className="mt-1 font-sans text-[0.72rem] text-ink/55">
                      {formatPercent(offer.discountPercent)} off · {offer.minNights}+ night
                      {offer.minNights === 1 ? "" : "s"} · {formatStayRange(offer.validFrom, offer.validTo)}{" "}
                      check-in
                    </p>
                  </div>
                  <Badge tone={offer.active ? "sage" : "terracotta"}>
                    {offer.active ? "Active" : "Inactive"}
                  </Badge>
                </div>
                {offer.description ? (
                  <p className="mt-3 font-serif text-[0.95rem] leading-[1.65] text-ink/70">
                    {offer.description}
                  </p>
                ) : null}
                <p className="mt-3 font-sans text-[0.7rem] text-ink/55">
                  Eligible: {offer.roomTypeNames.length > 0 ? offer.roomTypeNames.join(", ") : "No room types"}
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-ink/10 pt-4">
                  <OfferActiveToggle offerId={offer.id} active={offer.active} />
                  <DeleteOfferForm offerId={offer.id} name={offer.name} />
                </div>
                <details className="mt-4 border-t border-ink/10 pt-3">
                  <summary className="cursor-pointer font-sans text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-deep-sea focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta">
                    Edit offer
                  </summary>
                  <div className="mt-4">
                    <OfferForm offer={offer} roomTypes={roomTypes} />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
