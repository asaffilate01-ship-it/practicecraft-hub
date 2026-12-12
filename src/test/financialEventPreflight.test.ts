import { describe, expect, it } from "vitest";
import { inspectFinancialEvents } from "@/lib/financialEventPreflight";

const event = { version: 1, source: "meal-deck", source_account: "merchant-1", event_id: "sale-1", kind: "sale", accounting_date: "2026-12-12", currency: "GBP", gross_minor: 1200, net_minor: 1000, tax_minor: 200 };
const inspect = (rows: unknown) => inspectFinancialEvents(JSON.stringify(rows));

describe("local financial event contract", () => {
  it("separates sales, refunds, fees and settlements instead of treating payouts as income", () => {
    const result = inspect([event, { ...event, event_id: "refund-1", kind: "refund", gross_minor: 600, net_minor: 500, tax_minor: 100 }, { ...event, event_id: "fee-1", kind: "processing-fee", gross_minor: 30, net_minor: 30, tax_minor: 0 }, { ...event, event_id: "payout-1", kind: "settlement", gross_minor: 570, net_minor: 570, tax_minor: 0 }]);
    expect(result).toMatchObject({ ok: true, count: 4, summary: { sale: { gross_minor: 1200 }, refund: { gross_minor: 600 }, "processing-fee": { gross_minor: 30 }, settlement: { gross_minor: 570 } } });
  });
  it("rejects duplicate IDs even if amounts or kinds differ", () => {
    expect(inspect([event, { ...event, kind: "refund" }])).toMatchObject({ ok: false });
  });
  it("rejects mixed source accounts and unknown source/currency", () => {
    for (const patch of [{ source_account: "other" }, { source: "dishbee" }, { currency: "USD" }, { source: "unknown" }]) {
      expect(inspect([event, { ...event, event_id: "other", ...patch }])).toMatchObject({ ok: false });
    }
  });
  it("rejects unbalanced, fractional, negative, zero and unsafe monetary amounts", () => {
    for (const patch of [{ gross_minor: 1201 }, { gross_minor: 1.5 }, { tax_minor: -1 }, { gross_minor: 0, net_minor: 0, tax_minor: 0 }, { gross_minor: Number.MAX_SAFE_INTEGER }]) {
      expect(inspect([{ ...event, ...patch }])).toMatchObject({ ok: false });
    }
    expect(inspect([{ ...event, kind: "settlement" }])).toMatchObject({ ok: false });
  });
  it("rejects invalid dates, unknown fields and non-opaque identifiers", () => {
    for (const patch of [{ accounting_date: "2026-02-30" }, { client_email: "a@example.test" }, { event_id: "a@example.test" }, { version: 2 }]) {
      expect(inspect([{ ...event, ...patch }])).toMatchObject({ ok: false });
    }
  });
  it("rejects malformed, empty and oversized payloads", () => {
    expect(inspectFinancialEvents("{")).toMatchObject({ ok: false });
    expect(inspect([])).toMatchObject({ ok: false });
    expect(inspectFinancialEvents(" ".repeat(262145))).toMatchObject({ ok: false });
    expect(inspect(Array.from({ length: 1001 }, () => event))).toMatchObject({ ok: false });
  });
  it("reports the date range without returning source account identifiers or event IDs", () => {
    const result = inspect([event, { ...event, accounting_date: "2026-12-01", event_id: "earlier" }]);
    expect(result).toMatchObject({ ok: true, first_date: "2026-12-01", last_date: "2026-12-12" });
    expect(JSON.stringify(result)).not.toContain("merchant-1");
    expect(JSON.stringify(result)).not.toContain("sale-1");
  });
});
