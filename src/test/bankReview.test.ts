import {describe,expect,it} from "vitest";
import {buildManualBankAmount,requireReviewCategory} from "@/lib/bankReview";
const accounts=[{id:"bank",code:"1000",is_active:true,account_type:"asset"},{id:"expense",code:"5000",is_active:true,account_type:"expense"},{id:"inactive",code:"5001",is_active:false,account_type:"expense"}];
describe("reviewed bank transactions",()=>{
  it("uses exact signed whole pence",()=>{
    expect(buildManualBankAmount("12.01","debit","2026-11-30")).toBe(-1201);
    expect(buildManualBankAmount("0.01","credit","2026-11-30")).toBe(1);
  });
  it("rejects malformed, zero, negative and sub-penny amounts",()=>{
    for(const amount of ["0","-10","1.001","1e2","2oops",""])expect(()=>buildManualBankAmount(amount,"credit","2026-11-30")).toThrow();
  });
  it("rejects invalid calendar dates and directions",()=>{
    expect(()=>buildManualBankAmount("1","debit","2026-02-30")).toThrow();
    expect(()=>buildManualBankAmount("1","other","2026-11-30")).toThrow();
  });
  it("requires an active category distinct from a valid bank account",()=>{
    expect(()=>requireReviewCategory("expense","bank",accounts)).not.toThrow();
    for(const id of ["bank","inactive","missing"])expect(()=>requireReviewCategory(id,"bank",accounts)).toThrow();
    expect(()=>requireReviewCategory("expense",null,accounts)).toThrow();
    expect(()=>requireReviewCategory("bank","expense",accounts)).toThrow();
  });
});
