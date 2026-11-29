import { describe, expect, it } from "vitest";
import { parseTrialBalanceCsv, applyTrialBalanceImport, openingBalancePreview, TB_CSV_HEADER } from "@/lib/trialBalanceImport";
import { requireReconciledTrialBalance, validateTrialBalance } from "@/lib/accountsDraftMath";
import type { TBEntry } from "@/components/accounts/TrialBalanceStep";
const clientId="00000000-0000-4000-8000-000000000001";
const current={clientId,start:"2026-04-01",end:"2027-03-31"};
const prior={clientId,start:"2025-04-01",end:"2026-03-31"};
const line=(scope:typeof current,code:string,name:string,type:string,debit:string,credit:string)=>[scope.clientId,scope.start,scope.end,code,name,type,debit,credit].join(",");
const csv=(...lines:string[])=>[TB_CSV_HEADER,...lines].join("\r\n");
const row=(code:string,type:string,dr:number,cr:number,patch:Partial<TBEntry>={}):TBEntry=>({account_code:code,account_name:code,account_type:type,debit_pence:dr,credit_pence:cr,adjustment_debit_pence:0,adjustment_credit_pence:0,adjustment_notes:"",sort_order:10,comparative_debit_pence:0,comparative_credit_pence:0,...patch});
const source=parseTrialBalanceCsv(csv(line(prior,"1000",'"Bank, current"',"asset","1000","0"),line(prior,"3100","Retained earnings","equity","0","600"),line(prior,"4000","Sales","income","0","500"),line(prior,"6000","Expense","expense","100","0")),prior);
describe("Period-bound trial balance evidence",()=>{
  it("supports BOM, CRLF, quoted commas and escaped quotes",()=>{
    const parsed=parseTrialBalanceCsv("\uFEFF"+csv(line(current,"1000",'"Bank, ""current"""',"asset","1.23","0"),line(current,"3000","Capital","equity","0","1.23")),current);
    expect(parsed.entries[0].account_name).toBe('Bank, "current"');
    expect(parsed.debitPence).toBe(123);
    expect(parsed.creditPence).toBe(123);
  });
  it("rejects invalid fields instead of skipping rows or inferring zeros",()=>{
    for(const bad of [
      line(current,"1000","Bank","asset","1.005","0"),
      line(current,"1000","Bank","asset","","0"),
      line(current,"1000","Bank","asset","1e3","0"),
      line(current,"1000","Bank","asset","-1","0"),
      line(current,"1000","Bank","asset","1","1"),
      line(current,"1000","Bank","unknown","1","0"),
      line(current,"1000",'"Unclosed',"asset","1","0"),
      line(prior,"1000","Bank","asset","1","0"),
      line({...current,clientId:"00000000-0000-4000-8000-000000000002"},"1000","Bank","asset","1","0"),
      "incomplete"
    ])expect(()=>parseTrialBalanceCsv(csv(line(current,"3000","Capital","equity","0","1"),bad),current)).toThrow();
  });
  it("rejects duplicate account codes, including case differences",()=>{
    expect(()=>parseTrialBalanceCsv(csv(line(current,"Bank","Bank","asset","1","0"),line(current,"bank","Other","equity","0","1")),current)).toThrow();
  });
  it("previews unbalanced sources without allowing application",()=>{
    const parsed=parseTrialBalanceCsv(csv(line(current,"1000","Bank","asset","100","0")),current);
    expect(parsed.debitPence-parsed.creditPence).toBe(10000);
    expect(()=>applyTrialBalanceImport([],parsed,current,"current",true)).toThrow();
  });
  it("requires confirmation, the exact period and an empty current draft",()=>{
    const parsed=parseTrialBalanceCsv(csv(line(current,"1000","Bank","asset","1","0"),line(current,"3000","Capital","equity","0","1")),current);
    expect(applyTrialBalanceImport([],parsed,current,"current",true)).toHaveLength(2);
    expect(()=>applyTrialBalanceImport([],parsed,current,"current",false)).toThrow();
    expect(()=>applyTrialBalanceImport([row("1000","asset",100,0)],parsed,current,"current",true)).toThrow();
    expect(()=>applyTrialBalanceImport([],source,current,"current",true)).toThrow();
  });
  it("adds prior-year figures without changing base, adjustments or saved identities",()=>{
    const existing=[row("1000","asset",123,0,{id:"saved",adjustment_debit_pence:5,adjustment_notes:"Retain existing evidence"})];
    const merged=applyTrialBalanceImport(existing,source,current,"comparative",true);
    expect(merged[0]).toMatchObject({id:"saved",debit_pence:123,adjustment_debit_pence:5,adjustment_notes:"Retain existing evidence",comparative_debit_pence:100000});
    expect(merged[1]).toMatchObject({debit_pence:0,credit_pence:0,comparative_credit_pence:60000});
    expect(merged).toHaveLength(4);
    expect(()=>applyTrialBalanceImport(merged,source,current,"comparative",true)).toThrow();
    expect(()=>applyTrialBalanceImport([row("1000","expense",0,0)],source,current,"comparative",true)).toThrow();
    expect(()=>applyTrialBalanceImport([],source,prior,"comparative",true)).toThrow();
  });
  it("previews balanced opening balances by closing residual profit to confirmed equity",()=>{
    const result=openingBalancePreview(source,"3100");
    expect(result.profitPence).toBe(40000);
    expect(result.debitPence).toBe(100000);
    expect(result.creditPence).toBe(100000);
    expect(result.rows).toEqual([{code:"1000",name:"Bank, current",type:"asset",debitPence:100000,creditPence:0},{code:"3100",name:"Retained earnings",type:"equity",debitPence:0,creditPence:100000}]);
    expect(()=>openingBalancePreview(source,"4000")).toThrow();
  });
  it("retains a prior loss and closes it to equity without creating current income or expenses",()=>{
    const loss=parseTrialBalanceCsv(csv(line(prior,"1000","Bank","asset","400","0"),line(prior,"3100","Capital","equity","0","600"),line(prior,"6000","Costs","expense","200","0")),prior);
    const result=openingBalancePreview(loss,"3100");
    expect(result.profitPence).toBe(-20000);
    expect(result.rows[1].creditPence).toBe(40000);
    expect(result.debitPence).toBe(result.creditPence);
  });
  it("rejects separately unbalanced base and adjustment columns even if net balance cancels",()=>{
    expect(()=>requireReconciledTrialBalance([row("1","asset",100,0,{adjustment_credit_pence:100})],false)).toThrow(/unadjusted/);
    expect(()=>requireReconciledTrialBalance([row("1","asset",100,100,{adjustment_credit_pence:100})],false)).toThrow(/adjustment/);
    expect(()=>requireReconciledTrialBalance([row("1","asset",100,100,{comparative_debit_pence:50})],true)).toThrow(/comparative/);
    expect(requireReconciledTrialBalance([row("1","asset",100,100)],false).baseDifference).toBe(0);
  });
  it("rejects unsafe aggregate amounts and case-insensitive account duplication",()=>{
    expect(()=>validateTrialBalance([row("1","asset",Number.MAX_SAFE_INTEGER,1)])).toThrow(/aggregate/);
    expect(()=>validateTrialBalance([row("Bank","asset",1,0),row("bank","equity",0,1)])).toThrow(/Duplicate/);
  });
});
