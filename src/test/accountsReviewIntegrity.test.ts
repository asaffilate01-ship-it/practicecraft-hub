import {describe,it,expect} from "vitest";
import {evidenceReviewMetrics,exactConfirmationCoverage,isEditableReviewStatus,requireReviewScope,reviewNote} from "@/lib/accountsReviewIntegrity";
import {requiredConfirmationKeys} from "@/lib/accountsConfirmations";

const scope={tenantId:"tenant-a",clientId:"client-a",periodId:"period-a",start:"2025-04-01",end:"2026-03-31"};
const period={id:scope.periodId,tenant_id:scope.tenantId,client_id:scope.clientId,period_start:scope.start,period_end:scope.end,status:"open"};
const checks=requiredConfirmationKeys.map(check_key=>({check_key,status:"complete",notes:"Checked the original supporting records."}));
describe("Period-bound accounting review",()=>{
  it("accepts only editable current period controls",()=>{
    expect(()=>requireReviewScope(scope,period,{status:"drafting"})).not.toThrow();
    expect(()=>requireReviewScope(scope,{...period,status:"in_progress"},{status:"reopened"})).not.toThrow();
    for(const control of [null,{status:"prepared"},{status:"locked"},{status:"unknown"}])expect(()=>requireReviewScope(scope,period,control)).toThrow();
    for(const status of ["review","filed","closed"])expect(()=>requireReviewScope(scope,{...period,status},{status:"drafting"})).toThrow();
    expect(isEditableReviewStatus(undefined)).toBe(false);
  });
  it("rejects scope and date changes before a decision can be recorded",()=>{
    for(const patch of [{tenant_id:"other"},{client_id:"other"},{id:"other"},{period_end:"2026-04-01"}])expect(()=>requireReviewScope(scope,{...period,...patch},{status:"drafting"})).toThrow();
    expect(()=>requireReviewScope({...scope,start:"2025-02-29"},{...period,period_start:"2025-02-29"},{status:"drafting"})).toThrow();
  });
  it("requires meaningful bounded source notes",()=>{
    expect(reviewNote("  Reviewed source invoice and statement.  ")).toBe("Reviewed source invoice and statement.");
    for(const note of ["","short","x".repeat(1001)])expect(()=>reviewNote(note)).toThrow();
  });
  it("requires all twelve year-end controls, not simply all visible rows",()=>{
    expect(requiredConfirmationKeys).toHaveLength(12);
    expect(exactConfirmationCoverage(checks)).toMatchObject({ready:true,documented:12,missing:[]});
    expect(exactConfirmationCoverage(checks.slice(1))).toMatchObject({ready:false,missing:[checks[0].check_key]});
    expect(exactConfirmationCoverage([]).ready).toBe(false);
    expect(exactConfirmationCoverage([...checks,checks[0]]).ready).toBe(false);
  });
  it("requires evidence-backed conclusions and preserves optional additional controls",()=>{
    const partial=checks.map((row,i)=>i===0?{...row,status:"blocked"}:row);
    expect(exactConfirmationCoverage(partial).ready).toBe(false);
    expect(exactConfirmationCoverage(checks.map((row,i)=>i===0?{...row,notes:"short"}:row)).ready).toBe(false);
    expect(exactConfirmationCoverage(checks.map((row,i)=>i===0?{...row,status:"not_applicable"}:row)).ready).toBe(true);
    expect(exactConfirmationCoverage([...checks,{check_key:"additional",status:"in_progress",notes:null}]).ready).toBe(false);
  });
  it("counts unique confirmed transactions with available source documents only",()=>{
    const tx=[{id:"a",transaction_date:scope.start,amount_pence:-100},{id:"b",transaction_date:scope.end,amount_pence:200},{id:"old",transaction_date:"2025-03-31",amount_pence:100}];
    const docs=[{id:"d",status:"pending"},{id:"e",status:"processed"},{id:"archived",status:"archived"}];
    const matches=[{bank_transaction_id:"a",document_id:"d",status:"confirmed"},{bank_transaction_id:"a",document_id:"e",status:"confirmed"},{bank_transaction_id:"old",document_id:"d",status:"confirmed"},{bank_transaction_id:"b",document_id:"archived",status:"confirmed"},{bank_transaction_id:"b",document_id:"e",status:"suggested"}];
    expect(evidenceReviewMetrics(tx,docs,matches,scope)).toEqual({totalTransactions:2,coveredTransactions:1,unexplainedTransactions:1,coverage:50,confirmedDocuments:2,unresolvedLinks:2});
  });
  it("does not invent zero percent coverage for an empty denominator",()=>{
    expect(evidenceReviewMetrics([],[],[],scope)).toMatchObject({coverage:null,totalTransactions:0,coveredTransactions:0});
  });
});
