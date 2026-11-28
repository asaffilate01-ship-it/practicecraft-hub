import { describe, expect, it } from "vitest";
import { checklistCompletion, dashboardAccess, verifiedCount } from "@/lib/dashboardAccess";
import type { StaffRole } from "@/practice/auth/staffSession";

const features = { clients: true, tasks: true, vat: true, accounts: true, billing: true, reports: true };
const base = { staff: true, loading: false, role: "owner" as StaffRole, can: () => true, features };
describe("TaxLounge dashboard access", () => {
  it("honours the authorised owner scope", () => {
    expect(Object.values(dashboardAccess(base)).every(Boolean)).toBe(true);
  });
  it("fails closed for portal users or pending permissions", () => {
    for (const overrides of [{ staff: false }, { loading: true }]) {
      expect(Object.values(dashboardAccess({ ...base, ...overrides })).some(Boolean)).toBe(false);
    }
  });
  it("applies the existing role restrictions even with granted permissions", () => {
    const access = dashboardAccess({ ...base, role: "payroll" });
    expect(access.clients).toBe(true);
    expect(access.tasks).toBe(true);
    expect(access.accounts).toBe(false);
    expect(access.vat).toBe(false);
    expect(access.billing).toBe(false);
  });
  it("requires both permission and plan entitlement", () => {
    const access = dashboardAccess({ ...base, can: module => module !== "billing", features: { ...features, accounts: false } });
    expect(access.billing).toBe(false);
    expect(access.accounts).toBe(false);
    expect(access.clients).toBe(true);
  });
});
describe("verified dashboard totals", () => {
  it("preserves a confirmed zero and rejects missing or failed counts", () => {
    expect(verifiedCount({ count: 0, error: null })).toBe(0);
    expect(verifiedCount({ count: 2048, error: null })).toBe(2048);
    expect(() => verifiedCount({ count: null, error: null })).toThrow();
    expect(() => verifiedCount({ count: 0, error: new Error("denied") })).toThrow("denied");
    expect(() => verifiedCount({ count: -1, error: null })).toThrow();
  });
  it("distinguishes an unconfigured checklist from incomplete work", () => {
    expect(checklistCompletion(0, 0)).toBeNull();
    expect(checklistCompletion(0, 4)).toBe(0);
    expect(checklistCompletion(3, 4)).toBe(75);
    expect(() => checklistCompletion(5, 4)).toThrow();
  });
});
