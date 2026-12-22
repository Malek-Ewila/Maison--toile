"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { formatHoldRemaining } from "@/modules/booking/guest-flow-shared";

/**
 * Countdown driven by the server's authoritative hold deadline.
 *
 * The server also returns its current time; on mount we compute a small clock
 * offset so a guest's device clock cannot make the hold look longer than it is.
 * When the countdown reaches zero the page refreshes once to render the
 * kernel's expired state. Refreshing or retrying never changes the deadline.
 */
export function HoldCountdown({
  holdExpiresAt,
  serverNow,
  deadlineLabel,
  className,
}: {
  holdExpiresAt: string;
  serverNow: string;
  deadlineLabel?: string;
  className?: string;
}) {
  const router = useRouter();
  const expiresMs = useMemo(() => new Date(holdExpiresAt).getTime(), [holdExpiresAt]);
  const initialRemaining = Math.max(0, expiresMs - new Date(serverNow).getTime());
  const [remainingMs, setRemainingMs] = useState(initialRemaining);
  const skewRef = useRef(0);
  const refreshedRef = useRef(false);

  useEffect(() => {
    refreshedRef.current = false;
  }, [expiresMs]);

  useEffect(() => {
    skewRef.current = new Date(serverNow).getTime() - Date.now();

    const tick = () => {
      const serverAlignedNow = Date.now() + skewRef.current;
      const nextRemaining = Math.max(0, expiresMs - serverAlignedNow);
      setRemainingMs(nextRemaining);

      if (nextRemaining <= 0 && !refreshedRef.current) {
        refreshedRef.current = true;
        router.refresh();
      }
    };

    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [expiresMs, serverNow, router]);

  const expired = remainingMs <= 0;

  return (
    <div
      className={cn(
        "rounded-2xl border border-terracotta/30 bg-terracotta/5 px-4 py-4 sm:px-5",
        className,
      )}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <p className="eyebrow text-terracotta">
          {expired ? "Hold expired" : "Your room is held"}
        </p>
        <p
          role="timer"
          aria-live="off"
          className={cn(
            "font-display text-[2rem] leading-none font-[380] tracking-[-0.02em] tabular-nums",
            expired ? "text-terracotta" : "text-deep-sea",
          )}
        >
          {expired ? "00:00" : formatHoldRemaining(remainingMs)}
        </p>
      </div>
      <p className="mt-2 font-sans text-[0.75rem] leading-relaxed text-ink/75">
        {expired
          ? "Your hold has ended and the room is being released. Refresh or start a new search to check availability again."
          : "Complete the demo deposit before the timer ends. Refreshing or retrying does not extend the hold."}
      </p>
      {deadlineLabel && !expired ? (
        <p className="mt-1 font-sans text-[0.7rem] leading-relaxed text-ink/65">
          Hold expires at {deadlineLabel}.
        </p>
      ) : null}
    </div>
  );
}
