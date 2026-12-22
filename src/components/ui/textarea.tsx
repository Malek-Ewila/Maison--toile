import type * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Editorial underline textarea matching the shared Input primitive, with a
 * visible focus outline and terracotta invalid/focus states.
 */
export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(
        "min-h-28 w-full resize-y rounded-none border-0 border-b border-ink/25 bg-transparent px-0 py-2 font-sans text-[0.95rem] leading-relaxed text-ink placeholder:text-ink/35 transition-colors duration-200 hover:border-ink/45 focus:border-terracotta focus:outline-2 focus:outline-offset-4 focus:outline-terracotta/50 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-terracotta/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-terracotta",
        className,
      )}
      {...props}
    />
  );
}
