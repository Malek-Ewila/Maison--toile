import { cn } from "@/lib/utils";

/** Eight-pointed star mark — the "étoile" of Maison Étoile. */
export function StarMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      aria-hidden="true"
      fill="none"
      className={cn("h-6 w-6", className)}
    >
      <path
        d="M24 2c1.8 12.4 9.6 20.2 22 22-12.4 1.8-20.2 9.6-22 22-1.8-12.4-9.6-20.2-22-22C14.4 22.2 22.2 14.4 24 2Z"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <path
        d="M24 2c1.8 12.4 9.6 20.2 22 22-12.4 1.8-20.2 9.6-22 22-1.8-12.4-9.6-20.2-22-22C14.4 22.2 22.2 14.4 24 2Z"
        transform="rotate(45 24 24)"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinejoin="round"
        opacity="0.75"
      />
      <circle cx="24" cy="24" r="3" fill="currentColor" />
    </svg>
  );
}

export function Wordmark({
  className,
  tone = "ink",
}: {
  className?: string;
  tone?: "ink" | "paper";
}) {
  return (
    <span className={cn("inline-flex items-center gap-3", className)}>
      <StarMark className={tone === "ink" ? "text-brass" : "text-brass"} />
      <span className="flex flex-col leading-none">
        <span
          className={cn(
            "font-display text-[1.35rem] font-medium tracking-[-0.01em]",
            tone === "ink" ? "text-ink" : "text-paper",
          )}
        >
          Maison Étoile
        </span>
        <span
          className={cn(
            "mt-1 font-sans text-[0.5625rem] font-medium uppercase tracking-[0.32em]",
            tone === "ink" ? "text-ink/55" : "text-paper/60",
          )}
        >
          Garden City · Cairo
        </span>
      </span>
    </span>
  );
}
