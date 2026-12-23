import type { Metadata } from "next";
import Link from "next/link";
import { AdminPageHeader } from "@/components/admin/page-header";
import { StaffNotice } from "@/components/staff/staff-notice";
import { buttonVariants } from "@/components/ui/button";
import { requireAdmin } from "@/lib/staff-session";
import { listActivityActions, listActivityLog } from "@/modules/admin/reports";
import { auditActionLabel } from "@/modules/staff/presentation";

export const metadata: Metadata = {
  title: "Activity log",
  description: "Cross-reservation administrative and reservation audit trail with actor attribution.",
};

export const dynamic = "force-dynamic";

function when(value: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: "UTC",
  }).format(value);
}

export default async function AdminActivityPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; action?: string | string[] }>;
}) {
  const [, params] = await Promise.all([requireAdmin(), searchParams]);
  const q = typeof params.q === "string" ? params.q : "";
  const action = typeof params.action === "string" ? params.action : "";
  const [entries, actions] = await Promise.all([
    listActivityLog({ q, action, limit: 200 }),
    listActivityActions(),
  ]);

  return (
    <div className="mx-auto max-w-6xl px-6 py-10 lg:py-14">
      <AdminPageHeader
        eyebrow="Administration · Audit"
        title="Activity"
        script="trail."
        body="Append-only record of reservation and administrative mutations. Each entry carries its actor attribution, entity, optional reservation link and value-free metadata; newest entries appear first."
      />

      <form method="get" action="/staff/admin/activity" className="mt-7 flex flex-wrap items-end gap-x-5 gap-y-4 rounded-2xl border border-ink/10 bg-paper p-5">
        <div className="min-w-48 flex-1">
          <label
            htmlFor="activity-search"
            className="block font-sans text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-ink/60"
          >
            Search
          </label>
          <input
            id="activity-search"
            name="q"
            defaultValue={q}
            maxLength={100}
            placeholder="Guest, actor, summary or entity…"
            className="h-10 w-full rounded-none border-0 border-b border-ink/25 bg-transparent px-0 font-sans text-[0.88rem] text-ink placeholder:text-ink/35 focus:border-terracotta focus:outline-2 focus:outline-offset-2 focus:outline-terracotta/50"
          />
        </div>
        <div className="min-w-48">
          <label
            htmlFor="activity-action"
            className="block font-sans text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-ink/60"
          >
            Action
          </label>
          <select
            id="activity-action"
            name="action"
            defaultValue={action}
            className="h-10 w-full rounded-none border-0 border-b border-ink/25 bg-transparent px-0 font-sans text-[0.88rem] text-ink focus:border-terracotta focus:outline-2 focus:outline-offset-2 focus:outline-terracotta/50"
          >
            <option value="">All actions</option>
            {actions.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className={buttonVariants({ size: "md" })}>
          Filter
        </button>
        {q || action ? (
          <Link href="/staff/admin/activity" className={buttonVariants({ variant: "ghost", size: "md" })}>
            Clear
          </Link>
        ) : null}
        <p className="ml-auto font-sans text-[0.7rem] text-ink/50" role="status">
          {entries.length} entr{entries.length === 1 ? "y" : "ies"} · up to 200 newest
        </p>
      </form>

      {entries.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-dashed border-ink/20 px-6 py-10 text-center">
          <p className="font-display text-[1.3rem] font-[380]">No matching activity.</p>
          <p className="mt-2 font-serif text-[0.94rem] text-ink/60">
            {q || action
              ? "Try clearing or widening the filter."
              : "Mutations will appear here as staff and guests use the system."}
          </p>
        </div>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-xl border border-ink/10 bg-paper">
          <table className="w-full min-w-[980px] border-collapse text-left font-sans text-[0.76rem]">
            <thead>
              <tr className="border-b border-ink/15 text-[0.6rem] uppercase tracking-[0.14em] text-ink/55">
                <th scope="col" className="px-4 py-3 font-semibold">When (UTC)</th>
                <th scope="col" className="px-4 py-3 font-semibold">Actor</th>
                <th scope="col" className="px-4 py-3 font-semibold">Action</th>
                <th scope="col" className="px-4 py-3 font-semibold">Entity</th>
                <th scope="col" className="px-4 py-3 font-semibold">Summary & metadata</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink/10">
              {entries.map((entry) => (
                <tr key={entry.id} className="align-top">
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums text-ink/60">
                    {when(entry.createdAt)}
                  </td>
                  <td className="px-4 py-3">
                    <span className="block font-medium text-ink">
                      {entry.actorName ?? entry.actorEmail ?? "Unknown actor"}
                    </span>
                    <span className="mt-0.5 block text-[0.66rem] text-ink/50">
                      {entry.actorType}
                      {entry.actorEmail && entry.actorName ? ` · ${entry.actorEmail}` : ""}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="block font-medium text-ink">{auditActionLabel(entry.action)}</span>
                    <code className="mt-0.5 block text-[0.64rem] text-ink/45">{entry.action}</code>
                  </td>
                  <td className="px-4 py-3 text-ink/65">
                    <span className="block">{entry.entityType}</span>
                    {entry.entityId ? (
                      <code className="mt-0.5 block max-w-36 truncate text-[0.64rem] text-ink/40">
                        {entry.entityId}
                      </code>
                    ) : null}
                    {entry.reservationId ? (
                      <Link
                        href={`/staff/bookings/${entry.reservationId}`}
                        className="mt-1 inline-block font-semibold text-deep-sea underline-offset-4 hover:text-terracotta hover:underline"
                      >
                        Open reservation →
                      </Link>
                    ) : null}
                  </td>
                  <td className="max-w-md px-4 py-3">
                    <p className="leading-relaxed text-ink/75">{entry.summary ?? "—"}</p>
                    {entry.metadata ? (
                      <details className="mt-1.5">
                        <summary className="cursor-pointer text-[0.66rem] font-semibold uppercase tracking-[0.12em] text-ink/45 hover:text-terracotta">
                          Metadata
                        </summary>
                        <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded bg-ink/5 p-2 font-mono text-[0.64rem] leading-relaxed text-ink/70">
                          {JSON.stringify(entry.metadata, null, 2)}
                        </pre>
                      </details>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-4">
        <StaffNotice
          tone="info"
          message="Audit entries are append-only. This screen is read-only and administrators cannot edit or delete history."
        />
      </div>
    </div>
  );
}
