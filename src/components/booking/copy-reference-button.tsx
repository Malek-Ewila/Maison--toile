"use client";

import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function fallbackCopy(text: string): boolean {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  }
  document.body.removeChild(textarea);
  return copied;
}

export function CopyReferenceButton({
  reference,
  className,
}: {
  reference: string;
  className?: string;
}) {
  const [status, setStatus] = useState<"idle" | "copied" | "error">("idle");

  useEffect(() => {
    if (status === "idle") {
      return;
    }
    const timer = window.setTimeout(() => setStatus("idle"), 2500);
    return () => window.clearTimeout(timer);
  }, [status]);

  async function handleCopy() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(reference);
        setStatus("copied");
        return;
      }
      setStatus(fallbackCopy(reference) ? "copied" : "error");
    } catch {
      setStatus(fallbackCopy(reference) ? "copied" : "error");
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={handleCopy}
        className={cn(buttonVariants({ variant: "secondary", size: "sm" }), className)}
        aria-label={`Copy reservation reference ${reference}`}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-3.5 w-3.5"
        >
          <rect x="9" y="9" width="11" height="11" rx="2" />
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
        </svg>
        {status === "copied" ? "Copied" : status === "error" ? "Copy failed" : "Copy reference"}
      </button>
      <span role="status" aria-live="polite" className="sr-only">
        {status === "copied"
          ? "Reservation reference copied to clipboard."
          : status === "error"
            ? "Could not copy the reservation reference. Select and copy it manually."
            : ""}
      </span>
    </span>
  );
}
