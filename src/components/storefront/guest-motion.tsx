"use client";

import { Fragment, useEffect, useRef, type ReactNode } from "react";
import { usePathname } from "next/navigation";

const NON_VISUAL_TAGS = new Set(["SCRIPT", "STYLE", "LINK", "TEMPLATE"]);

/**
 * Entrance motion for the guest-facing shell.
 *
 * Targets meaningful containers only — direct children of `<main>` and of the
 * footer — and reveals each one once when it first enters the viewport. Staff
 * and authentication routes do not use `SiteShell`, so they stay untouched.
 */
export function GuestMotion({
  children,
  footer,
}: {
  children: ReactNode;
  footer: ReactNode;
}) {
  const pathname = usePathname();
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const targets = Array.from(
      root.querySelectorAll<HTMLElement>(":scope > main > *, :scope > footer > *"),
    ).filter((target) => !NON_VISUAL_TAGS.has(target.tagName));

    if (targets.length === 0) return;

    const revealAll = () => {
      for (const target of targets) {
        target.dataset.motion = "visible";
      }
    };

    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    );

    if (prefersReducedMotion.matches || !("IntersectionObserver" in window)) {
      revealAll();
      return;
    }

    for (const target of targets) {
      delete target.dataset.motion;
    }

    let firstFrame = 0;
    let secondFrame = 0;
    let observer: IntersectionObserver | null = null;
    let cancelled = false;

    // Wait two frames so Next.js can finish its navigation scroll reset before
    // we decide which sections are actually in view.
    firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => {
        if (cancelled) return;

        observer = new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              if (!entry.isIntersecting) continue;
              const target = entry.target as HTMLElement;
              target.dataset.motion = "visible";
              observer?.unobserve(target);
            }
          },
          { threshold: 0 },
        );

        for (const target of targets) {
          observer.observe(target);
        }
      });
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(firstFrame);
      cancelAnimationFrame(secondFrame);
      observer?.disconnect();
    };
  }, [pathname]);

  return (
    <div ref={rootRef} data-guest-motion="">
      <main id="main" key={`main:${pathname}`}>
        {children}
      </main>
      <Fragment key={`footer:${pathname}`}>{footer}</Fragment>
    </div>
  );
}
