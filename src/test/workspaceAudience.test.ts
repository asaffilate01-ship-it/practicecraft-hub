import { describe, expect, it } from "vitest";
import { workspaceAudience, workspaceHome } from "@/lib/workspaceAudience";

describe("workspace audience routing", () => {
  it.each(["super_admin", "firm_owner", "manager", "staff", "payroll_officer"])("allows known staff role %s", role => {
    expect(workspaceAudience({ tenantId: "practice", userKind: "staff", role })).toBe("staff");
  });
  it.each(["client_admin", "client_user"])("isolates client role %s", role => {
    expect(workspaceAudience({ tenantId: "practice", userKind: "portal", role })).toBe("client");
  });
  it("isolates employees from staff and client workspaces", () => {
    expect(workspaceAudience({ tenantId: "practice", userKind: "portal", role: "employee" })).toBe("employee");
    expect(workspaceAudience({ tenantId: "practice", userKind: "staff", role: "employee" })).toBe("unavailable");
  });
  it("fails closed for incomplete, unknown or mismatched identities", () => {
    for (const identity of [
      { tenantId: null, userKind: "staff", role: "firm_owner" },
      { tenantId: " ", userKind: "portal", role: "client_user" },
      { tenantId: "practice", userKind: "unknown", role: "firm_owner" },
      { tenantId: "practice", userKind: "staff", role: null },
      { tenantId: "practice", userKind: "portal", role: "manager" },
      { tenantId: "practice", userKind: "staff", role: "client_admin" },
      { tenantId: "practice", userKind: "portal", role: "unexpected" },
    ]) expect(workspaceAudience(identity)).toBe("unavailable");
  });
  it("redirects only to the actual audience home without an unknown fallback", () => {
    expect(workspaceHome("staff")).toBe("/");
    expect(workspaceHome("client")).toBe("/portal");
    expect(workspaceHome("employee")).toBe("/employee");
    expect(workspaceHome("unavailable")).toBeNull();
  });
});
