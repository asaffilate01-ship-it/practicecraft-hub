import { describe, expect, it } from "vitest";
import { inspectQuickEntryLines } from "@/lib/quickEntry";

describe("Quick Entry persisted line inspection", () => {
  it("identifies balanced positive whole-pence lines", () => {
    expect(inspectQuickEntryLines([{ debit: 12.34, credit: 0 }, { debit: 0, credit: 12.34 }])).toEqual({ status: "balanced", debitPence: 1234, creditPence: 1234 });
  });
  it("does not mistake absent or incomplete lines for a balanced draft", () => {
    expect(inspectQuickEntryLines(undefined).status).toBe("unknown");
    expect(inspectQuickEntryLines([]).status).toBe("incomplete");
    expect(inspectQuickEntryLines([{ debit: 10, credit: 0 }]).status).toBe("incomplete");
    expect(inspectQuickEntryLines([{ debit: 10, credit: 0 }, { debit: 0, credit: 9 }]).status).toBe("incomplete");
  });
  it("rejects invalid amounts and lines with both sides populated", () => {
    for (const line of [{ debit: -1, credit: 0 }, { debit: 1, credit: 1 }, { debit: 0, credit: 0 }, { debit: 1.001, credit: 0 }, { debit: Infinity, credit: 0 }]) {
      expect(inspectQuickEntryLines([line]).status).toBe("invalid");
    }
  });
});
