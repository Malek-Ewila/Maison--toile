import "server-only";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";
import { canAccessAdministration, isStaffRole, type StaffRole } from "./roles";

export type StaffSession = {
  user: {
    id: string;
    name: string;
    email: string;
    role: StaffRole;
  };
};

/**
 * Resolve the signed-in staff member from the Better Auth session cookie.
 *
 * Authorization is always checked here on the server — never only in the proxy
 * or in client components. An inactive staff member or a user without a valid
 * staff role is treated as signed out.
 */
export async function getStaffSession(): Promise<StaffSession | null> {
  const result = await auth.api.getSession({ headers: await headers() });
  if (!result) {
    return null;
  }

  const { user } = result;
  if (!user.active || !isStaffRole(user.role)) {
    return null;
  }

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    },
  };
}

export async function requireStaff(): Promise<StaffSession> {
  const session = await getStaffSession();
  if (!session) {
    redirect("/staff/login");
  }
  return session;
}

export async function requireAdmin(): Promise<StaffSession> {
  const session = await requireStaff();
  if (!canAccessAdministration(session.user.role)) {
    redirect("/staff?forbidden=admin");
  }
  return session;
}
