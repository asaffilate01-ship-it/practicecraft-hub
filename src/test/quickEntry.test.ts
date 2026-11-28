import { describe, expect, it } from "vitest";
import { buildQuickEntry, parsePence } from "@/lib/quickEntry";
const accounts = [
  { id: "expense", code: "5000", account_type: "expense" },
  { id: "sales", code: "4000", account_type: "income" },
  { id: "bank", code: "1000", account_type: "asset" },
  { id: "debtors", code: "1100", account_type: "asset" },
  { id: "creditors", code: "2000", account_type: "liability" },
  { id: "vat", code: "1300", account_type: "asset" },
];
const form = { net_amount: "12.34", vat_amount: "2.47", account_id: "expense", bank_account_id: "bank", description: "Supplies", supplier_or_customer: "Example", date: "2026-11-28" };
describe("Quick Entry draft safeguards", () => {
  it("parses exact decimal amounts", () => {
    expect(parsePence("12.34")).toBe(1234);
    expect(parsePence("0.1")).toBe(10);
    for (const value of ["-1", "1.001", "1e2", "1x", "Infinity", ""]) expect(() => parsePence(value)).toThrow();
  });
  it("produces balanced purchase, sale and petty cash lines", () => {
    for (const kind of ["purchase", "sales", "petty_cash"] as const) {
      const lines = buildQuickEntry(kind, { ...form, account_id: kind === "sales" ? "sales" : "expense" }, accounts);
      expect(lines).toHaveLength(3);
      expect(lines.reduce((sum, line) => sum + Math.round(line.debit * 100), 0)).toBe(1481);
      expect(lines.reduce((sum, line) => sum + Math.round(line.credit * 100), 0)).toBe(1481);
    }
  });
  it("rejects missing controls and invalid account choices", () => {
    expect(() => buildQuickEntry("purchase", form, accounts.filter(a => a.id !== "vat"))).toThrow();
    expect(() => buildQuickEntry("purchase", form, accounts.filter(a => a.id !== "creditors"))).toThrow();
    expect(() => buildQuickEntry("petty_cash", { ...form, bank_account_id: "" }, accounts)).toThrow();
    expect(() => buildQuickEntry("sales", form, accounts)).toThrow();
  });
  it("rejects zero amounts and invalid dates", () => {
    expect(() => buildQuickEntry("purchase", { ...form, net_amount: "0" }, accounts)).toThrow();
    expect(() => buildQuickEntry("purchase", { ...form, date: "2026-02-30" }, accounts)).toThrow();
  });
});
