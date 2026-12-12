import { describe, expect, it } from "vitest";
import { portalDateLabel, portalDeadlineCountdown, recordedVatAmount, resolvePortalClient } from "@/lib/portalRecordScope";

describe("portal record scoping", () => {
  const row = { client_id: "client-a", tenant_id: "tenant-a", portal_role: "client_admin" };
  it("allows only an exact active membership result", () => {
    expect(resolvePortalClient(row, "tenant-a", "client_admin")).toBe("client-a");
    expect(resolvePortalClient(row, "tenant-b", "client_admin")).toBeNull();
    expect(resolvePortalClient(row, "tenant-a", "client_user")).toBeNull();
    expect(resolvePortalClient(row, "tenant-a", "employee")).toBeNull();
    expect(resolvePortalClient({ ...row, client_id: null }, "tenant-a", "client_admin")).toBeNull();
    expect(resolvePortalClient(null, "tenant-a", "client_admin")).toBeNull();
  });
  it("uses the UK calendar date across UTC midnight and daylight savings", () => {
    const now = new Date("2026-07-01T23:30:00Z");
    expect(portalDeadlineCountdown("2026-07-01", now)).toBe("1d overdue");
    expect(portalDeadlineCountdown("2026-07-02", now)).toBe("Due today");
    expect(portalDeadlineCountdown("2026-07-03", now)).toBe("1d remaining");
  });
  it("does not turn invalid dates or missing financial amounts into valid values", () => {
    expect(portalDateLabel("2026-02-30")).toBe("Not recorded");
    expect(portalDeadlineCountdown(null)).toBe("Due date not recorded");
    expect(recordedVatAmount(null)).toBe("Not recorded");
    expect(recordedVatAmount(NaN)).toBe("Not recorded");
    expect(recordedVatAmount(0)).toBe("£0.00");
  });
});
