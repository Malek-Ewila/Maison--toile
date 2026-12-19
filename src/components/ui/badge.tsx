import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-sans text-[0.625rem] font-semibold uppercase tracking-[0.16em] leading-none",
  {
    variants: {
      tone: {
        sea: "border-deep-sea/20 bg-deep-sea/5 text-deep-sea",
        brass: "border-brass/40 bg-brass/10 text-ink",
        terracotta: "border-terracotta/30 bg-terracotta/10 text-terracotta",
        sage: "border-sage/40 bg-sage/10 text-ink",
      },
    },
    defaultVariants: {
      tone: "sea",
    },
  },
);

export type BadgeProps = React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>;

export function Badge({ className, tone, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
