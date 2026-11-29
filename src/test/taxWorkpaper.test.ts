import { describe, expect, it } from "vitest";
import { draftTaxBridge, estimateCorporationTax, taxEstimateFingerprint } from "@/lib/taxWorkpaper";
import type { TBEntry } from "@/components/accounts/TrialBalanceStep";

const row=(code:string,type:string,debit:number,credit:number):TBEntry=>({account_code:code,account_name:code,account_type:type,debit_pence:debit,credit_pence:credit,adjustment_debit_pence:0,adjustment_credit_pence:0,adjustment_notes:"",sort_order:10,comparative_debit_pence:0,comparative_credit_pence:0});
const start="2025-10-01",end="2026-09-30";
const input=(taxable:number,augmented=taxable)=>({confirmedTaxablePence:taxable,augmentedPence:augmented,scopeConfirmed:true,evidence:"Reviewed computation and confirmed eligibility"});
const estimate=(n:number,a=n)=>estimateCorporationTax(start,end,input(n,a));
const adjustments={disallowableExpenses:0,capitalAllowances:0,tradingLossesBf:0,otherIncome:0,charitableDonations:0};
describe("Tax preparation workpapers",()=>{
  it("matches HMRC CTM03925 example before statutory whole-pound rounding",()=>{
    expect(estimate(9000000,9800000)).toEqual({liabilityPence:2040612,reliefPence:209388,band:"marginal relief"});
  });
  it("calculates small, marginal and main rate estimates at the boundaries",()=>{
    expect(estimate(0).liabilityPence).toBe(0);
    expect(estimate(5000000).liabilityPence).toBe(950000);
    expect(estimate(10000000).liabilityPence).toBe(2275000);
    expect(estimate(25000000).liabilityPence).toBe(6250000);
    expect(estimate(30000000).liabilityPence).toBe(7500000);
  });
  it("uses augmented profits, not taxable profits alone, to determine the band",()=>{
    expect(estimate(4000000,25000000)).toMatchObject({liabilityPence:1000000,band:"main rate"});
    expect(estimate(4000000,6000000).band).toBe("marginal relief");
  });
  it("rejects unsupported periods, unconfirmed scope and inconsistent inputs",()=>{
    expect(()=>estimateCorporationTax("2026-01-01","2026-06-30",input(100))).toThrow();
    expect(()=>estimateCorporationTax("2026-04-02","2027-04-01",input(100))).toThrow();
    expect(()=>estimateCorporationTax("2022-01-01","2022-12-31",input(100))).toThrow();
    expect(()=>estimateCorporationTax(start,end,{...input(100),scopeConfirmed:false})).toThrow();
    expect(()=>estimateCorporationTax(start,end,{...input(100),evidence:" "})).toThrow();
    expect(()=>estimate(101,100)).toThrow();
    expect(()=>estimate(1.5)).toThrow();
  });
  it("retains signed accounting losses and refund amounts",()=>{
    const entries=[row("4000","income",0,10000),row("4100","income",2000,0),row("6000","expense",9000,0),row("1000","asset",0,1000)];
    expect(draftTaxBridge(entries,adjustments,true)).toMatchObject({income:8000,expenses:9000,accountingProfit:-1000,tradingDraft:-1000,bridge:-1000});
    expect(draftTaxBridge(entries,{...adjustments,disallowableExpenses:300,capitalAllowances:500},false).bridge).toBe(-1200);
  });
  it("rejects invalid adjustments or unreconciled accounts",()=>{
    const entries=[row("1000","asset",100,0),row("4000","income",0,100)];
    expect(()=>draftTaxBridge(entries,{...adjustments,capitalAllowances:-1},true)).toThrow();
    expect(()=>draftTaxBridge([entries[0]],adjustments,true)).toThrow();
  });
  it("invalidates the estimate when period or signed source amounts change",()=>{
    const entries=[row("1000","asset",100,0),row("4000","income",0,100)];
    const fingerprint=taxEstimateFingerprint(entries,start,end,adjustments);
    expect(taxEstimateFingerprint([...entries].reverse(),start,end,adjustments)).toBe(fingerprint);
    expect(taxEstimateFingerprint(entries,start,end,{...adjustments,otherIncome:1})).not.toBe(fingerprint);
    expect(taxEstimateFingerprint(entries,"2024-10-01",end,adjustments)).not.toBe(fingerprint);
    expect(taxEstimateFingerprint([{...entries[0],debit_pence:101},entries[1]],start,end,adjustments)).not.toBe(fingerprint);
  });
});
