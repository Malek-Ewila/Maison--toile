import { NextResponse, type NextRequest } from "next/server";

/**
 * Host-based staff entry point.
 *
 * Requests arriving on the staff host (e.g. `staff.localhost:3000` or
 * `staff.your-domain.com`) are rewritten into the `/staff` route segment, so
 * `/` on that host is the staff sign-in / front desk and `/login` is
 * `/staff/login`. API routes, Next.js assets and files with an extension are
 * never rewritten.
 *
 * This proxy only performs routing. Authentication and role authorization are
 * enforced in the staff layouts and pages (`src/lib/staff-session.ts`).
 */
function normalizeHost(host: string | null): string {
  if (!host) return "";
  // Strip the port, and handle IPv6 brackets if one is ever used.
  const withoutPort = host.startsWith("[") ? host.replace(/^\[|\](:\d+)?$/g, "") : host.split(":")[0];
  return withoutPort.toLowerCase();
}

export function proxy(request: NextRequest) {
  const staffHost = (process.env.STAFF_HOST ?? "staff.localhost").trim().toLowerCase();
  const requestHost = normalizeHost(request.headers.get("host"));

  if (!staffHost || requestHost !== staffHost) {
    return NextResponse.next();
  }

  const { pathname } = request.nextUrl;
  if (pathname === "/staff" || pathname.startsWith("/staff/")) {
    return NextResponse.next();
  }

  const url = request.nextUrl.clone();
  url.pathname = pathname === "/" ? "/staff" : `/staff${pathname}`;
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: [
    // Everything except API routes, Next.js internals and static files.
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\.[a-zA-Z0-9]+$).*)",
  ],
};
