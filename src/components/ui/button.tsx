import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex cursor-pointer items-center justify-center gap-2.5 whitespace-nowrap rounded-full font-sans text-[0.75rem] font-medium uppercase tracking-[0.18em] transition-colors duration-300 ease-editorial focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-terracotta disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        primary: "bg-deep-sea text-paper hover:bg-ink",
        secondary:
          "border border-deep-sea/25 bg-transparent text-deep-sea hover:border-deep-sea hover:bg-deep-sea hover:text-paper",
        terracotta: "bg-terracotta text-paper hover:bg-[#8c3a27]",
        ghost: "text-deep-sea hover:bg-deep-sea/5",
        onDark:
          "border border-paper/30 text-paper hover:border-paper hover:bg-paper hover:text-deep-sea",
      },
      size: {
        sm: "h-9 px-4",
        md: "h-11 px-6",
        lg: "h-12 px-8",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

export type ButtonProps = React.ComponentProps<"button"> & VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, type = "button", ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
