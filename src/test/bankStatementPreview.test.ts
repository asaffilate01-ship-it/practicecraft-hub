import {describe,expect,it} from "vitest";
import {parseBankCsv} from "@/lib/bankCsv";
import {inspectBankStatement} from "@/lib/bankStatementPreview";

describe("reviewed statement imports",()=>{
  it("checks exact movement and running balances in ascending statement order",()=>{
    const result=inspectBankStatement(parseBankCsv("Date,Description,Amount,Balance\n2026-11-01,Receipt,10.01,110.01\n2026-11-02,Purchase,-2.02,107.99"));
    expect(result).toEqual({count:2,credits:1001,debits:202,net:799,firstDate:"2026-11-01",lastDate:"2026-11-02",balanceStatus:"consistent"});
  });
  it("accepts reverse statement order and detects broken running balances",()=>{
    const reversed="Date,Description,Amount,Balance\n2026-11-02,Purchase,-2.02,107.99\n2026-11-01,Receipt,10.01,110.01";
    expect(inspectBankStatement(parseBankCsv(reversed)).balanceStatus).toBe("consistent");
    expect(inspectBankStatement(parseBankCsv(reversed.replace("107.99","108.00"))).balanceStatus).toBe("inconsistent");
  });
  it("does not claim balance validation without sufficient balance records",()=>{
    expect(inspectBankStatement(parseBankCsv("Date,Description,Amount\n2026-11-01,Receipt,10.01")).balanceStatus).toBe("unavailable");
  });
  it("blocks an entire file containing invalid money, dates or malformed fields",()=>{
    for(const row of ["2026-11-02,Bad,1.001","2026-02-30,Bad,1","2026-11-02,Bad,1e2","2026-11-02,Bad,1,extra"]){
      const parsed=parseBankCsv("Date,Description,Amount\n2026-11-01,Good,1\n"+row);
      expect(parsed.errors.length).toBeGreaterThan(0);
      expect(()=>inspectBankStatement(parsed)).toThrow();
    }
    expect(()=>inspectBankStatement(parseBankCsv('Date,Description,Amount\n2026-11-01,"Unclosed,10'))).toThrow();
  });
  it("rejects conflicting debit and credit and malformed optional balances",()=>{
    for(const row of ["2026-11-01,Bad,10,20,100","2026-11-01,Bad,10,,unknown"]){
      expect(()=>inspectBankStatement(parseBankCsv("Date,Description,Debit,Credit,Balance\n"+row))).toThrow();
    }
  });
  it("accepts unambiguous GBP grouped amounts and signed accounting parentheses",()=>{
    const parsed=parseBankCsv('Date,Description,Amount\n2026-11-01,Receipt,"£1,234.56"\n2026-11-02,Purchase,(10.01)');
    expect(parsed.errors).toEqual([]);
    expect(parsed.transactions.map(r=>r.amount_pence)).toEqual([123456,-1001]);
  });
});
