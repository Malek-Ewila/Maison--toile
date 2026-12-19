import type * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Editorial underline input. A visible focus outline is kept for keyboard
 * users, and the underline turns terracotta while focused.
 */
export function Input({ className, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      className={cn(
        "h-12 w-full rounded-none border-0 border-b border-ink/25 bg-transparent px-0 font-sans text-[0.95rem] text-ink placeholder:text-ink/35 transition-colors duration-200 hover:border-ink/45 focus:border-terracotta focus:outline-2 focus:outline-offset-4 focus:outline-terracotta/50 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-terracotta/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-terracotta",
        className,
      )}
      {...props}
    />
  );
}
