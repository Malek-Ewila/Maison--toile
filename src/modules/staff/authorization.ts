import { eq } from "drizzle-orm";
import type { DbExecutor } from "@/db/executor";
import { user } from "@/db/schema";
import { isStaffRole, type StaffRole } from "@/lib/roles";
import { StaffAuthorizationError } from "@/modules/booking/errors";

export type ActiveStaffPrincipal = {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
};

/**
 * Resolve an active staff actor inside a database transaction. Every staff
 * mutation calls this again so server authorization never relies solely on the
 * page/session layer or on client-supplied role data.
 */
export async function assertActiveStaff(
  executor: DbExecutor,
  userId: string | null | undefined,
  options: { adminOnly?: boolean } = {},
): Promise<ActiveStaffPrincipal> {
  const id = userId?.trim();
  if (!id || id.length > 64) {
    throw new StaffAuthorizationError();
  }

  const [row] = await executor
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      active: user.active,
    })
    .from(user)
    .where(eq(user.id, id))
    .limit(1);

  if (!row || !row.active || !isStaffRole(row.role)) {
    throw new StaffAuthorizationError();
  }

  if (options.adminOnly && row.role !== "admin") {
    throw new StaffAuthorizationError("Administrator access is required for this action.");
  }

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
  };
}

export function assertActiveAdmin(
  executor: DbExecutor,
  userId: string | null | undefined,
): Promise<ActiveStaffPrincipal> {
  return assertActiveStaff(executor, userId, { adminOnly: true });
}
