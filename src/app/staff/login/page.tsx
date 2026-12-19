import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { StarMark, Wordmark } from "@/components/brand-mark";
import { getStaffSession } from "@/lib/staff-session";
import { StaffLoginForm, type DemoAccount } from "./staff-login-form";

export const metadata: Metadata = {
  title: "Staff sign in",
  description: "Sign in to the Maison Étoile staff desk.",
};

function readDemoAccounts(): DemoAccount[] {
  // Demo credentials are a development convenience only. They are never sent
  // to the browser in a production build.
  if (process.env.NODE_ENV === "production") {
    return [];
  }

  return [
    {
      role: "admin",
      roleLabel: "Administrator",
      name: process.env.SEED_ADMIN_NAME ?? "Amina Saleh",
      email: process.env.SEED_ADMIN_EMAIL ?? "admin@maisonetoile.example",
      password: process.env.SEED_ADMIN_PASSWORD ?? "MaisonAdmin!2026",
    },
    {
      role: "receptionist",
      roleLabel: "Receptionist",
      name: process.env.SEED_RECEPTION_NAME ?? "Omar Hassan",
      email: process.env.SEED_RECEPTION_EMAIL ?? "reception@maisonetoile.example",
      password: process.env.SEED_RECEPTION_PASSWORD ?? "MaisonReception!2026",
    },
  ];
}

export default async function StaffLoginPage() {
  const session = await getStaffSession();
  if (session) {
    redirect("/staff");
  }

  const demoAccounts = readDemoAccounts();

  return (
    <main className="grid min-h-screen bg-paper lg:grid-cols-12">
      {/* Editorial panel (desktop) */}
      <section className="relative hidden overflow-hidden bg-deep-sea px-10 py-12 text-paper lg:col-span-5 lg:flex lg:flex-col lg:justify-between xl:px-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-48 -right-40 h-[38rem] w-[38rem] rounded-full border border-brass/20"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -right-24 h-[26rem] w-[26rem] rounded-full border border-brass/20"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-brass/10 blur-3xl"
        />

        <Link href="/" className="relative w-fit" aria-label="Maison Étoile — guest site">
          <Wordmark tone="paper" />
        </Link>

        <div className="relative">
          <p className="eyebrow text-brass">Staff desk</p>
          <p className="mt-6 max-w-md font-display text-[clamp(2.7rem,4.5vw,4.3rem)] leading-[1.02] font-[340] tracking-[-0.03em]">
            The house,{" "}
            <span className="script-accent inline-block pb-2 text-[1.08em] leading-[0.82] font-normal text-brass">
              behind the scenes.
            </span>
          </p>
          <p className="mt-6 max-w-sm font-serif text-[1.05rem] leading-[1.78] text-paper/72">
            Reservations, arrivals and the day-to-day running of Maison Étoile. Staff accounts
            only — guests never need to sign in.
          </p>
          <div className="mt-9 flex items-center gap-3">
            <StarMark className="h-4 w-4 text-brass" />
            <span className="h-px w-28 bg-gradient-to-r from-brass/70 to-transparent" />
          </div>
        </div>

        <div className="relative flex items-center gap-3 font-sans text-[0.625rem] font-medium uppercase tracking-[0.2em] text-paper/45">
          <span className="h-1.5 w-1.5 rounded-full bg-sage" aria-hidden="true" />
          Demo environment · Garden City, Cairo
        </div>
      </section>

      {/* Form panel */}
      <section className="relative flex flex-col justify-center px-6 pb-14 pt-28 sm:px-10 lg:col-span-7 lg:px-14 lg:py-14 xl:px-24">
        <Link href="/" className="absolute left-6 top-7 lg:hidden" aria-label="Maison Étoile — guest site">
          <Wordmark />
        </Link>

        <div className="mx-auto w-full max-w-md">
          <Link
            href="/"
            className="hidden items-center gap-2 font-sans text-[0.6875rem] font-medium uppercase tracking-[0.2em] text-ink/55 transition-colors duration-300 hover:text-terracotta lg:inline-flex"
          >
            <span aria-hidden="true">←</span> Back to the house
          </Link>

          <p className="eyebrow mt-10 text-terracotta lg:mt-14">Staff entrance</p>
          <h1 className="mt-4 font-display text-[clamp(2.4rem,4vw,2.9rem)] leading-[1.05] font-[350] tracking-[-0.025em]">
            Welcome back.
          </h1>
          <p className="mt-4 font-serif text-[1.05rem] leading-[1.7] text-ink/70">
            Sign in with the staff account provided by the hotel administrator.
          </p>

          <div className="mt-9">
            <StaffLoginForm demoAccounts={demoAccounts} />
          </div>

          <p className="mt-8 border-t border-ink/10 pt-5 font-sans text-[0.7rem] leading-relaxed text-ink/50">
            Access is limited to active staff. Receptionists manage daily operations;
            administrators also maintain rooms, rates, offers and reports — those tools arrive
            with the next build.
          </p>
        </div>
      </section>
    </main>
  );
}
