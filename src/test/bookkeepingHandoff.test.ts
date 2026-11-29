import { describe, expect, it } from "vitest";
import { accountsWorkspaceLink, buildManualJournal, validAccountingDate, londonAccountingDate } from "@/lib/bookkeepingHandoff";
const line = (account_id: string, debit: string, credit: string, description = "") => ({ account_id, debit, credit, description });
const accounts = new Set(["bank","sales"]);
describe("Bookkeeping handoff", () => {
  it("carries encoded client and accounting period identifiers into the workpaper", () => {
    expect(accountsWorkspaceLink("client","period","tb")).toBe("/accounts?client=client&period=period&step=tb");
    expect(accountsWorkspaceLink("a&b")).toBe("/accounts?client=a%26b");
    expect(accountsWorkspaceLink("client",undefined,"tb")).toBe("/accounts?client=client");
  });
  it("validates real accounting dates and UK local date boundaries", () => {
    expect(validAccountingDate("2026-02-29")).toBe(false);
    expect(validAccountingDate("2024-02-29")).toBe(true);
    expect(validAccountingDate("2026-04-31")).toBe(false);
    expect(londonAccountingDate(new Date("2026-07-01T23:30:00Z"))).toBe("2026-07-02");
  });
  it("builds exactly balanced draft lines and skips wholly empty placeholders", () => {
    expect(buildManualJournal([line("bank","1.23",""),line("sales","","1.23"),line("","","")],accounts)).toEqual([
      {account_id:"bank",debit:1.23,credit:0,description:null},{account_id:"sales",debit:0,credit:1.23,description:null}
    ]);
  });
  it("rejects partial, malformed, inactive and unbalanced journal lines", () => {
    for (const lines of [[line("bank","1",""),line("sales","","1.01")],[line("bank","1.001",""),line("sales","","1")],[line("missing","1",""),line("sales","","1")],[line("bank","1","1"),line("sales","1","1")],[line("bank","1",""),line("","","1")]]) expect(()=>buildManualJournal(lines,accounts)).toThrow();
  });
});
