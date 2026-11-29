import { describe, expect, it } from "vitest";
import type { TBEntry } from "@/components/accounts/TrialBalanceStep";
import { presentedBalance, retainSavedAccounts, statementTotals, validateTrialBalance } from "@/lib/accountsDraftMath";

const row = (code: string, type: string, debit: number, credit: number, patch: Partial<TBEntry> = {}): TBEntry => ({
  account_code: code, account_name: code, account_type: type, debit_pence: debit, credit_pence: credit,
  adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 10,
  comparative_debit_pence: 0, comparative_credit_pence: 0, ...patch,
});

describe("Signed financial statement calculations", () => {
  it("retains debit-side refunds, drawings and credit-side asset offsets", () => {
    const entries = [
      row("1000", "asset", 100000, 0),
      row("1401", "asset", 0, 10000),
      row("2000", "liability", 0, 20000),
      row("3000", "equity", 0, 50000),
      row("3100", "equity", 5000, 0),
      row("4000", "income", 0, 35000),
      row("4100", "income", 2000, 0),
      row("6000", "expense", 8000, 0),
    ];
    expect(presentedBalance(entries[1])).toBe(-10000);
    expect(presentedBalance(entries[4])).toBe(-5000);
    expect(statementTotals(entries)).toMatchObject({income:33000, overheads:8000, assets:90000, liabilities:20000, equity:45000, profit:25000, netAssets:70000, equityAndProfit:70000, difference:0});
  });
  it("includes adjustments and uses separate signed comparative values", () => {
    const entries = [row("1000","asset",10000,0,{adjustment_debit_pence:1000,comparative_debit_pence:8000}),row("4000","income",0,10000,{adjustment_credit_pence:1000,comparative_credit_pence:8000})];
    expect(statementTotals(entries).profit).toBe(11000);
    expect(statementTotals(entries,true)).toMatchObject({profit:8000,difference:0});
    expect(statementTotals([row("1000","asset",50,0)]).difference).toBe(50);
  });
  it("rejects missing, duplicate, malformed and fractional rows", () => {
    for (const entries of [[], [row("","asset",1,0)], [row("1","asset",0.1,0)], [row("1","unknown",0,0)], [row("1","asset",0,0),row("1","income",0,0)], [row("1","asset",-1,0)]]) expect(() => validateTrialBalance(entries)).toThrow();
  });
  it("preserves existing row identity and rejects omissions or unknown row ids", () => {
    const saved = [{id:"a",account_code:"1000"},{id:"b",account_code:"4000"}];
    const draft = [row("1000","asset",100,0),row("4000","income",0,100,{id:"b"})];
    expect(retainSavedAccounts(draft,saved).map(item=>item.previous?.id)).toEqual(["a","b"]);
    expect(() => retainSavedAccounts([draft[0]],saved)).toThrow();
    expect(() => retainSavedAccounts([row("1000","asset",100,0,{id:"other"}),draft[1]],saved)).toThrow();
  });
});
