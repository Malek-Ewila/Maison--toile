import { GuestMotion } from "./guest-motion";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";

export function SiteShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-screen overflow-x-clip">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-deep-sea focus:px-5 focus:py-3 focus:font-sans focus:text-xs focus:uppercase focus:tracking-[0.18em] focus:text-paper"
      >
        Skip to content
      </a>
      <SiteHeader />
      <GuestMotion footer={<SiteFooter />}>{children}</GuestMotion>
    </div>
  );
}
