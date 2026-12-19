"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";

export type DemoAccount = {
  role: "admin" | "receptionist";
  roleLabel: string;
  name: string;
  email: string;
  password: string;
};

export function StaffLoginForm({ demoAccounts }: { demoAccounts: DemoAccount[] }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending) return;

    setError(null);
    setIsPending(true);

    try {
      const { error: signInError } = await authClient.signIn.email({
        email: email.trim().toLowerCase(),
        password,
        rememberMe: true,
      });

      if (signInError) {
        // Deliberately generic: never reveal whether the email exists or the
        // account is deactivated.
        setError(
          "We couldn’t sign you in. Check your email and password, then ask an administrator if your account is active.",
        );
        return;
      }

      router.replace("/staff");
      router.refresh();
    } catch {
      setError("Something went wrong while signing in. Please try again.");
    } finally {
      setIsPending(false);
    }
  }

  function fillDemoAccount(account: DemoAccount) {
    setEmail(account.email);
    setPassword(account.password);
    setError(null);
  }

  return (
    <div>
      <form onSubmit={handleSubmit} className="space-y-7">
        {error ? (
          <div
            role="alert"
            className="border border-terracotta/30 bg-terracotta/10 px-4 py-3 font-sans text-[0.8125rem] leading-relaxed text-terracotta"
          >
            {error}
          </div>
        ) : null}

        <div>
          <label htmlFor="staff-email" className="eyebrow text-ink/60">
            Email address
          </label>
          <Input
            id="staff-email"
            name="email"
            type="email"
            autoComplete="username"
            inputMode="email"
            required
            autoFocus
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@maisonetoile.example"
            className="mt-3"
            aria-invalid={error ? true : undefined}
          />
        </div>

        <div>
          <label htmlFor="staff-password" className="eyebrow text-ink/60">
            Password
          </label>
          <Input
            id="staff-password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Your password"
            className="mt-3"
            aria-invalid={error ? true : undefined}
          />
        </div>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          className="w-full"
          disabled={isPending}
          aria-busy={isPending}
        >
          {isPending ? "Signing in…" : "Sign in to the staff desk"}
        </Button>
      </form>

      {demoAccounts.length > 0 ? (
        <div className="mt-9 border-t border-ink/10 pt-6">
          <p className="eyebrow text-ink/45">Local demo accounts</p>
          <div className="mt-4 grid gap-3">
            {demoAccounts.map((account) => (
              <button
                key={account.role}
                type="button"
                onClick={() => fillDemoAccount(account)}
                disabled={isPending}
                className="group flex cursor-pointer items-center justify-between gap-4 border border-ink/15 bg-paper-deep/40 px-4 py-3 text-left transition-colors duration-200 hover:border-terracotta/40 hover:bg-paper-deep/75 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span className="min-w-0">
                  <span className="block font-sans text-[0.625rem] font-semibold uppercase tracking-[0.18em] text-terracotta">
                    {account.roleLabel} · {account.name}
                  </span>
                  <span className="mt-1 block truncate font-sans text-[0.8125rem] text-ink/80">
                    {account.email}
                  </span>
                </span>
                <span className="shrink-0 font-sans text-[0.625rem] font-medium uppercase tracking-[0.16em] text-ink/45 transition-colors group-hover:text-terracotta">
                  Use →
                </span>
              </button>
            ))}
          </div>
          <p className="mt-3 font-sans text-[0.6875rem] leading-relaxed text-ink/45">
            Shown in development only. Select an account to fill the form, then press sign in.
          </p>
        </div>
      ) : null}
    </div>
  );
}
