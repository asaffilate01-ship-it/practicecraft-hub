import { describe, expect, it } from "vitest";
import { describeTenantUsage, isPracticeAdministrator } from "@/lib/tenantAdminSummary";

describe("Tenant administration integrity", () => {
  const owner = { userId: "user-a", tenantId: "practice-a", role: "firm_owner", userKind: "staff", loading: false, canViewSettings: true };
  it("allows authenticated practice owners and super administrators", () => {
    expect(isPracticeAdministrator(owner)).toBe(true);
    expect(isPracticeAdministrator({ ...owner, role: "super_admin" })).toBe(true);
  });
  it("denies non-owner, portal, unresolved and unauthenticated identities", () => {
    for (const input of [{ role: "manager" }, { role: "staff" }, { role: null }, { userKind: "portal" }, { tenantId: null }, { userId: null }, { loading: true }, { canViewSettings: false }]) {
      expect(isPracticeAdministrator({ ...owner, ...input })).toBe(false);
    }
  });
  it("preserves a real zero and distinguishes missing or invalid usage", () => {
    expect(describeTenantUsage(0, 20)).toMatchObject({ label: "0 / 20", percent: 0 });
    for (const count of [null, undefined, -1, NaN, 0.5]) expect(describeTenantUsage(count, 20).label).toBe("—");
    expect(describeTenantUsage(4, null).percent).toBeNull();
  });
  it("handles unlimited plans and zero allowance safely", () => {
    for (const limit of [-1, 999999]) expect(describeTenantUsage(25, limit)).toMatchObject({ percent: null, nearLimit: false, detail: "Unlimited plan allowance" });
    expect(describeTenantUsage(0, 0)).toMatchObject({ percent: 0, nearLimit: false });
    expect(describeTenantUsage(1, 0)).toMatchObject({ percent: 100, nearLimit: true });
  });
  it("marks near-limit and over-limit usage without overflow", () => {
    expect(describeTenantUsage(9, 10)).toMatchObject({ percent: 90, nearLimit: true });
    expect(describeTenantUsage(12, 10)).toMatchObject({ percent: 100, detail: "Above plan allowance" });
  });
});
