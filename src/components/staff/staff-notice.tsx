import { cn } from "@/lib/utils";

export function StaffNotice({
  message,
  tone = "success",
  className,
}: {
  message: string;
  tone?: "success" | "error" | "info";
  className?: string;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "border-l-2 px-4 py-3 font-sans text-[0.8125rem] leading-relaxed",
        tone === "success" && "border-sage bg-sage/10 text-ink",
        tone === "error" && "border-terracotta bg-terracotta/10 text-terracotta",
        tone === "info" && "border-brass bg-brass/10 text-ink",
        className,
      )}
    >
      {message}
    </div>
  );
}
