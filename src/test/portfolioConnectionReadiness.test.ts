import { describe, expect, it } from "vitest";
import { portfolioConnections, portfolioConnectionChecklist } from "@/lib/portfolioConnectionReadiness";

describe("portfolio connection planning", () => {
  it("restricts the checklist to the reviewed catalogue", () => {
    expect(portfolioConnectionChecklist("https://example.invalid")).toBeNull();
    expect(portfolioConnectionChecklist("unknown")).toBeNull();
    expect(new Set(portfolioConnections.map(p => p.key)).size).toBe(portfolioConnections.length);
  });
  it("does not claim live connections or include provider redirects", () => {
    for (const item of portfolioConnections) {
      const text = portfolioConnectionChecklist(item.key)!;
      expect(text).toContain("connection not verified or enabled");
      expect(text).toContain("No credentials, client data");
      expect(text).toContain("tenant/client isolation");
      expect(text).not.toMatch(/https?:\/\//);
    }
  });
  it("requires approved client intake and central identity checks", () => {
    expect(portfolioConnectionChecklist("taxnuvia")).toContain("reviewable lead");
    expect(portfolioConnectionChecklist("omniqora")).toContain("ACCOUNTANCY");
    expect(portfolioConnectionChecklist("omniqora")).toContain("autonomous posting or filing");
  });
});
