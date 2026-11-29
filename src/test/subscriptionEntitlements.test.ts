import { describe, expect, it } from "vitest";
import { recordedModules, practiceFeatureFlags, portalFeatureFlags, trustedBillingPortalUrl } from "@/lib/subscriptionEntitlements";

describe("Subscription navigation entitlements", () => {
  it("accepts only recorded active or trial plans with string modules", () => {
    expect(recordedModules("active", ["vat"])).toEqual(["vat"]);
    expect(recordedModules("trial", [])).toEqual([]);
    for (const status of [null, "cancelled", "past_due", "unknown"]) expect(recordedModules(status, ["vat"])).toBeNull();
    for (const value of [null, "vat", [true], { vat: true }]) expect(recordedModules("active", value)).toBeNull();
  });
  it("retains only basic practice navigation without a verified plan", () => {
    expect(practiceFeatureFlags(null)).toMatchObject({ clients: true, tasks: true, vat: false, payroll: false, bookkeeping: false });
    expect(practiceFeatureFlags(["vat"])).toMatchObject({ vat: true, payroll: false, accounts: false });
  });
  it("does not expose optional portal features on missing or malformed plan data", () => {
    expect(portalFeatureFlags("client_admin", null)).toMatchObject({ documents: true, invoices: false, vat: false, payslips: false, submissions: false });
    expect(portalFeatureFlags("client_user", ["billing", "payroll"])).toMatchObject({ invoices: true, payslips: true, vat: false });
  });
  it("keeps employees separate from client accounts and rejects unknown identities", () => {
    expect(portalFeatureFlags("employee", ["billing", "vat"])).toEqual({ payslips: true, settings: true });
    expect(portalFeatureFlags(null, ["billing"])).toEqual({});
    expect(portalFeatureFlags("staff", ["billing"])).toEqual({});
  });
  it("only accepts HTTPS Stripe billing portal redirects", () => {
    expect(trustedBillingPortalUrl("https://billing.stripe.com/p/session/test")).toBe("https://billing.stripe.com/p/session/test");
    for (const url of ["http://billing.stripe.com/p/session/test", "https://billing.stripe.com.example.test/", "https://evil.test/", "https://evil.test@billing.stripe.com/", "https://billing.stripe.com:444/", "javascript:alert(1)", null]) {
      expect(trustedBillingPortalUrl(url)).toBeNull();
    }
  });
});
