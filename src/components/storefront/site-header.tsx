import Link from "next/link";
import { Wordmark } from "@/components/brand-mark";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const navItems = [
  { href: "/#house", label: "The house" },
  { href: "/rooms", label: "Rooms & suites" },
  { href: "/#plan", label: "Plan your stay" },
  { href: "/lookup", label: "Find booking" },
  { href: "/#contact", label: "Contact" },
];

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-brass/25 bg-paper/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-4 sm:px-6 lg:px-10 lg:py-6">
        <Link href="/" aria-label="Maison Étoile — home" className="shrink-0">
          <Wordmark />
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-5 lg:flex xl:gap-8">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="font-sans text-[0.6875rem] font-medium uppercase tracking-[0.2em] text-ink/75 transition-colors duration-300 hover:text-terracotta"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-1 sm:gap-3">
          <Link
            href="/lookup"
            className="hidden rounded-full px-2 py-2 font-sans text-[0.6875rem] font-semibold uppercase tracking-[0.18em] text-deep-sea transition-colors duration-300 hover:text-terracotta sm:inline lg:hidden"
          >
            My booking
          </Link>
          <Link
            href="/rooms"
            className="rounded-full px-2 py-2 font-sans text-[0.6875rem] font-semibold uppercase tracking-[0.18em] text-deep-sea transition-colors duration-300 hover:text-terracotta lg:hidden"
          >
            Rooms
          </Link>
          <Link
            href="/staff/login"
            className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "px-4 sm:px-5")}
          >
            <span className="hidden sm:inline">Staff entrance</span>
            <span className="sm:hidden">Staff</span>
          </Link>
        </div>
      </div>
    </header>
  );
}
