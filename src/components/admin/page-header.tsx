export function AdminPageHeader({
  eyebrow,
  title,
  script,
  body,
}: {
  eyebrow: string;
  title: string;
  script: string;
  body: string;
}) {
  return (
    <div>
      <p className="eyebrow text-terracotta">{eyebrow}</p>
      <h1 className="mt-4 font-display text-[clamp(2.3rem,4.5vw,3.5rem)] leading-[1.02] font-[340] tracking-[-0.03em]">
        {title}{" "}
        <span className="script-accent inline-block pb-2 text-[1.03em] leading-[0.82] font-normal text-terracotta">
          {script}
        </span>
      </h1>
      <p className="mt-4 max-w-2xl font-serif text-[1.03rem] leading-[1.72] text-ink/70">{body}</p>
    </div>
  );
}
