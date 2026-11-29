import { describe, expect, it } from "vitest";
import type { TBEntry } from "@/components/accounts/TrialBalanceStep";
import { applyCutoffDraft, cutoffAmount, readCutoffWorkpapers, removeCutoffDraft, type CutoffInput } from "@/lib/cutoffWorkpapers";
const scope={periodId:"period-a",start:"2025-04-01",end:"2026-03-31"};
const row=(code:string,type:string,dr=0,cr=0):TBEntry=>({account_code:code,account_name:code,account_type:type,debit_pence:dr,credit_pence:cr,adjustment_debit_pence:0,adjustment_credit_pence:0,adjustment_notes:"",sort_order:10,comparative_debit_pence:0,comparative_credit_pence:0});
const entries=[row("1200","asset"),row("2100","liability"),row("6100","expense",120000),row("4000","income",0,120000)];
const input=(patch:Partial<CutoffInput>={}):CutoffInput=>({id:"00000000-0000-4000-8000-000000000001",kind:"prepayment",reference:"INV-001",reason:"Confirmed service coverage against the source invoice.",sourcePence:120000,coverageStart:"2026-03-02",coverageEnd:"2026-04-30",debitCode:"1200",creditCode:"6100",confirmed:true,...patch});
describe("Year-end cut-off workpapers",()=>{
  it("apportions future service days in integer pence with a single rounding step",()=>{
    expect(cutoffAmount("prepayment",120000,"2026-03-02","2026-04-30",scope)).toBe(60000);
    expect(cutoffAmount("deferred_income",101,"2026-03-31","2026-04-01",scope)).toBe(51);
  });
  it("rejects unsupported dates, out-of-period coverage and invalid amounts",()=>{
    for(const args of [[120000,"2025-03-31","2026-04-30"],[120000,"2026-04-01","2026-04-30"],[120000,"2026-03-02","2026-03-31"],[1.5,"2026-03-02","2026-04-30"],[1,"2026-03-02","2026-04-01"]] as const)expect(()=>cutoffAmount("prepayment",args[0],args[1],args[2],scope)).toThrow();
    expect(()=>cutoffAmount("expense_accrual",100,"2026-03-02","",scope)).toThrow();
  });
  it("adds balanced prepayment entries and retains the original evidence",()=>{
    const result=applyCutoffDraft(entries,input(),scope);
    expect(result[0].adjustment_debit_pence).toBe(60000);
    expect(result[2].adjustment_credit_pence).toBe(60000);
    expect(result[0].adjustment_notes).toBe(result[2].adjustment_notes);
    expect(readCutoffWorkpapers(result,scope)[0]).toMatchObject({reference:"INV-001",amountPence:60000,periodId:"period-a"});
    expect(entries[0].adjustment_debit_pence).toBe(0);
  });
  it("supports accrued expenses, accrued income and deferred income with the correct account classifications",()=>{
    const a=applyCutoffDraft(entries,input({kind:"expense_accrual",coverageStart:"",coverageEnd:"",debitCode:"6100",creditCode:"2100",sourcePence:20000}),scope);
    expect(a[2].adjustment_debit_pence).toBe(20000);expect(a[1].adjustment_credit_pence).toBe(20000);
    const b=applyCutoffDraft(entries,input({kind:"accrued_income",coverageStart:"",coverageEnd:"",debitCode:"1200",creditCode:"4000",sourcePence:30000}),scope);
    expect(b[0].adjustment_debit_pence).toBe(30000);expect(b[3].adjustment_credit_pence).toBe(30000);
    const c=applyCutoffDraft(entries,input({kind:"deferred_income",debitCode:"4000",creditCode:"2100"}),scope);
    expect(c[3].adjustment_debit_pence).toBe(60000);expect(c[1].adjustment_credit_pence).toBe(60000);
  });
  it("requires confirmation, source support and correct account classifications",()=>{
    for(const patch of [{confirmed:false},{reason:"yes"},{debitCode:"2100"},{sourcePence:120001},{reference:" "}] as Partial<CutoffInput>[])expect(()=>applyCutoffDraft(entries,input(patch),scope)).toThrow();
    expect(()=>applyCutoffDraft([{...entries[0],adjustment_notes:"Existing note"},...entries.slice(1)],input(),scope)).toThrow();
  });
  it("blocks duplicates, changed amounts, missing paired rows and cross-period use",()=>{
    const result=applyCutoffDraft(entries,input(),scope);
    expect(()=>applyCutoffDraft(result,input(),scope)).toThrow();
    expect(()=>readCutoffWorkpapers(result.map((r,i)=>i===0?{...r,adjustment_debit_pence:1}:r),scope)).toThrow();
    expect(()=>readCutoffWorkpapers(result.slice(1),scope)).toThrow();
    expect(()=>readCutoffWorkpapers(result,{...scope,periodId:"other"})).toThrow();
  });
  it("removes only an intact pair while retaining all original account rows and balances",()=>{
    const result=applyCutoffDraft(entries,input(),scope);
    expect(removeCutoffDraft(result,input().id,scope)).toEqual(entries);
    expect(()=>removeCutoffDraft(result.slice(1),input().id,scope)).toThrow();
  });
});
