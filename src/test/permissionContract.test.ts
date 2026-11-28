import { describe, expect, it } from "vitest";
import { can, type PermissionsJSON } from "@/rbac/permissionUtils";

describe("Permission catalogue enforcement", () => {
  it("permits explicit known boolean grants only", () => {
    const permissions = { accounts: { view: true, prepare: true, edit: true }, ledger: { view: false } };
    expect(can(permissions, "accounts", "view")).toBe(true);
    expect(can(permissions, "accounts", "prepare")).toBe(true);
    expect(can(permissions, "accounts", "edit")).toBe(false);
    expect(can(permissions, "ledger", "view")).toBe(false);
  });
  it("does not accept malformed truthy values", () => {
    for (const value of ["true", "false", 1, [], {}, null]) {
      const permissions = { settings: { edit: value } } as unknown as PermissionsJSON;
      expect(can(permissions, "settings", "edit")).toBe(false);
    }
  });
  it("denies absent or unknown permissions safely", () => {
    expect(can(null, "settings", "edit")).toBe(false);
    expect(can({}, "settings", "edit")).toBe(false);
    expect(can({ imaginary: { view: true } }, "imaginary", "view")).toBe(false);
    expect(can({}, "constructor", "view")).toBe(false);
  });
});
