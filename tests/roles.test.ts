import { describe, expect, it } from "vitest";
import {
  canAccessAdministration,
  isStaffRole,
  staffRoleLabels,
  staffRoleValues,
} from "@/lib/roles";

describe("staff roles", () => {
  it("defines exactly the two approved roles", () => {
    expect(staffRoleValues).toEqual(["receptionist", "admin"]);
    expect(staffRoleLabels).toEqual({ receptionist: "Receptionist", admin: "Administrator" });
  });

  it("recognizes only known role strings", () => {
    expect(isStaffRole("admin")).toBe(true);
    expect(isStaffRole("receptionist")).toBe(true);
    expect(isStaffRole("guest")).toBe(false);
    expect(isStaffRole(null)).toBe(false);
    expect(isStaffRole(undefined)).toBe(false);
  });

  it("restricts administration to administrators", () => {
    expect(canAccessAdministration("admin")).toBe(true);
    expect(canAccessAdministration("receptionist")).toBe(false);
  });
});
