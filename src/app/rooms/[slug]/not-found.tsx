import Link from "next/link";
import { StarMark } from "@/components/brand-mark";
import { SiteShell } from "@/components/storefront/site-shell";
import { buttonVariants } from "@/components/ui/button";

export default function RoomNotFound() {
  return (
    <SiteShell>
      <section className="mx-auto max-w-3xl px-6 py-24 text-center lg:py-32">
        <StarMark className="mx-auto h-8 w-8 text-terracotta" />
        <p className="eyebrow mt-6 text-terracotta">Room not found</p>
        <h1 className="mt-5 font-display text-[clamp(2.6rem,5vw,4rem)] leading-[1.02] font-[340] tracking-[-0.03em]">
          This room is not part of the house.
        </h1>
        <p className="mx-auto mt-5 max-w-lg font-serif text-[1.08rem] leading-[1.78] text-ink/70">
          The room type may have been retired from the collection, or the address was
          mistyped. Browse the current rooms and suites to see what is available.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-4">
          <Link href="/rooms" className={buttonVariants({ variant: "primary", size: "lg" })}>
            Browse all rooms
          </Link>
          <Link href="/" className={buttonVariants({ variant: "secondary", size: "lg" })}>
            Back to the house
          </Link>
        </div>
      </section>
    </SiteShell>
  );
}
