export const staffRoleValues = ["receptionist", "admin"] as const;
export type StaffRole = (typeof staffRoleValues)[number];

export const staffRoleLabels: Record<StaffRole, string> = {
  receptionist: "Receptionist",
  admin: "Administrator",
};

export function isStaffRole(value: unknown): value is StaffRole {
  return typeof value === "string" && (staffRoleValues as readonly string[]).includes(value);
}

export function canAccessAdministration(role: StaffRole): boolean {
  return role === "admin";
}
