import Link from "next/link";
import { StarMark, Wordmark } from "@/components/brand-mark";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const wanderLinks = [
  { href: "/#house", label: "The house" },
  { href: "/rooms", label: "Rooms & suites" },
  { href: "/#plan", label: "Plan your stay" },
  { href: "/lookup", label: "Find your booking" },
  { href: "/staff/login", label: "Staff entrance" },
];

export function SiteFooter() {
  return (
    <footer id="contact" className="relative scroll-mt-24 overflow-hidden bg-deep-sea text-paper">
      <div className="mx-auto grid max-w-7xl gap-12 px-6 py-16 lg:grid-cols-12 lg:gap-8 lg:px-10 lg:py-20">
        <div className="lg:col-span-5">
          <Wordmark tone="paper" />
          <p className="mt-6 max-w-sm font-serif text-[1.05rem] leading-[1.75] text-paper/72">
            A fictional boutique hotel in Garden City, Cairo — eighteen rooms, one courtyard
            and a great deal of afternoon light.
          </p>
          <p className="script-accent mt-8 text-4xl text-brass">À bientôt.</p>
        </div>

        <div className="lg:col-span-3 lg:col-start-7">
          <p className="eyebrow text-paper/70">Wander</p>
          <ul className="mt-5 space-y-3 font-serif text-[1.02rem] text-paper/80">
            {wanderLinks.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="transition-colors duration-300 hover:text-brass"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-3">
          <p className="eyebrow text-paper/70">Contact</p>
          <address className="mt-5 not-italic font-serif text-[1.02rem] leading-[1.75] text-paper/80">
            <p>Garden City</p>
            <p>Cairo, Egypt</p>
            <p className="mt-3">
              <a
                href="mailto:hello@maisonetoile.example"
                className="transition-colors duration-300 hover:text-brass"
              >
                hello@maisonetoile.example
              </a>
            </p>
            <p className="mt-3 font-sans text-[0.6875rem] uppercase tracking-[0.16em] text-paper/70">
              Reception · daily, 7am–11pm
            </p>
          </address>

          <div className="mt-6 flex items-center gap-3 border-t border-paper/15 pt-5">
            <StarMark className="h-4 w-4 text-brass" />
            <p className="font-sans text-[0.7rem] leading-relaxed text-paper/70">
              Demo property · demo payments only
            </p>
          </div>

          <Link
            href="/staff/login"
            className={cn(buttonVariants({ variant: "onDark", size: "sm" }), "mt-6")}
          >
            Staff entrance
          </Link>
        </div>
      </div>

      <div className="border-t border-paper/10">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-6 py-6 font-sans text-[0.625rem] font-medium uppercase tracking-[0.16em] text-paper/70 sm:flex-row sm:items-center sm:justify-between lg:px-10">
          <p>© 2026 Maison Étoile · Fictional demo property</p>
          <p>Live availability, EGP pricing &amp; demo checkout · No real card charged</p>
        </div>
      </div>
    </footer>
  );
}
