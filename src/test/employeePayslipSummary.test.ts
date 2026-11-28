import { describe, expect, it } from "vitest";
import { ukPayslipTaxYear, sumRecordedPence, formatRecordedPence } from "@/lib/employeePayslipSummary";

describe("Employee payslip summary", () => {
  it("uses 6 April rather than 1 April for the UK tax year", () => {
    expect(ukPayslipTaxYear("2026-04-01")).toBe("2025/2026");
    expect(ukPayslipTaxYear("2026-04-05")).toBe("2025/2026");
    expect(ukPayslipTaxYear("2026-04-06")).toBe("2026/2027");
    expect(ukPayslipTaxYear("2027-01-01")).toBe("2026/2027");
  });
  it("does not assign invalid or missing pay dates to a tax year", () => {
    for (const date of [null, undefined, "2026-02-30", "2026-4-6", "not a date"]) expect(ukPayslipTaxYear(date)).toBeNull();
  });
  it("keeps verified zero and signed pence values but rejects missing data", () => {
    expect(sumRecordedPence([])).toBe(0);
    expect(sumRecordedPence([1200, -200])).toBe(1000);
    expect(sumRecordedPence([1200, null])).toBeNull();
    expect(sumRecordedPence([0.5])).toBeNull();
    expect(sumRecordedPence([Number.MAX_SAFE_INTEGER, 1])).toBeNull();
    expect(formatRecordedPence(null)).toBe("—");
    expect(formatRecordedPence(0)).toBe("£0.00");
  });
});
