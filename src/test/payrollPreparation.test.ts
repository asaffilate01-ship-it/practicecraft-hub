import { describe, expect, it } from "vitest";
import { payrollPeriod, validateDraftRun, regularDeductionCheck } from "@/lib/payrollPreparation";

describe("Payroll preparation controls",()=>{
  it("derives monthly periods from the payment date, including the 6 April boundary",()=>{
    expect(payrollPeriod("2026-04-05","monthly")).toEqual({taxYear:"2025/26",taxPeriod:12});
    expect(payrollPeriod("2026-04-06","monthly")).toEqual({taxYear:"2026/27",taxPeriod:1});
    expect(payrollPeriod("2026-05-05","monthly").taxPeriod).toBe(1);
    expect(payrollPeriod("2026-05-06","monthly").taxPeriod).toBe(2);
    expect(payrollPeriod("2027-04-05","monthly").taxPeriod).toBe(12);
  });
  it("retains week 53 and rejects invalid dates or unsupported frequencies",()=>{
    expect(payrollPeriod("2026-04-06","weekly").taxPeriod).toBe(1);
    expect(payrollPeriod("2026-04-13","weekly").taxPeriod).toBe(2);
    expect(payrollPeriod("2027-04-05","weekly").taxPeriod).toBe(53);
    expect(()=>payrollPeriod("2026-02-30","monthly")).toThrow();
    expect(()=>payrollPeriod("2026-05-01","four_weekly")).toThrow();
    expect(()=>validateDraftRun("2026-05-01","2026-04-01","2026-05-02","monthly")).toThrow();
    expect(()=>validateDraftRun("2026-05-01","2026-04-30","2026-04-01","monthly")).toThrow();
  });
});
const base={payDate:"2026-07-10",frequency:"weekly",niCategory:"A",director:false,confirmed:true,niEarningsPence:100000,loanEarningsPence:56500,loanPlan:"plan_1",postgraduate:false};
describe("Restricted 2026/27 deduction check",()=>{
  it("matches the published weekly category A example and employer rate",()=>{
    expect(regularDeductionCheck(base)).toMatchObject({employeeNiPence:5866,employerNiPence:13560,studentLoanPence:400});
  });
  it("uses the monthly thresholds and rounds loan deductions down to whole pounds",()=>{
    expect(regularDeductionCheck({...base,frequency:"monthly",niEarningsPence:300000,loanEarningsPence:208300,loanPlan:"none",postgraduate:true})).toMatchObject({employeeNiPence:15616,employerNiPence:38745,studentLoanPence:0,postgraduatePence:1900});
  });
  it("rounds exact half pennies down for employer NI",()=>{
    expect(regularDeductionCheck({...base,niEarningsPence:9610}).employerNiPence).toBe(1);
  });
  it("rejects unsupported year, director, NI category, missing confirmation and invalid inputs",()=>{
    for(const patch of [{payDate:"2026-04-05"},{director:true},{niCategory:"B"},{confirmed:false},{niEarningsPence:-1},{loanEarningsPence:1.5},{loanPlan:"unknown"},{frequency:"fortnightly"}]) expect(()=>regularDeductionCheck({...base,...patch})).toThrow();
  });
});
