import { describe, expect, it } from "vitest";
import { buildSelfAssessmentPeriod, selfAssessmentForm } from "@/lib/selfAssessmentPreparation";
const valid={tenantId:"t",clientId:"c",entityType:"sole_trader",form:"sa100",start:"2026-04-06",end:"2027-04-05"};
describe("Self Assessment preparation",()=>{
  it("creates an open period without implying tax preparation or filing is complete",()=>{
    expect(buildSelfAssessmentPeriod(valid)).toMatchObject({tenant_id:"t",client_id:"c",period_type:"sa100",status:"open",sa_status:"not_started",filing_deadline:null});
  });
  it("matches supported client entities to their return types",()=>{
    expect(selfAssessmentForm("sole_trader")).toBe("sa100");
    expect(buildSelfAssessmentPeriod({...valid,entityType:"partnership",form:"sa800"}).period_type).toBe("sa800");
    expect(buildSelfAssessmentPeriod({...valid,entityType:"trust",form:"sa900"}).period_type).toBe("sa900");
    expect(selfAssessmentForm("ltd")).toBeNull();
    expect(()=>buildSelfAssessmentPeriod({...valid,entityType:"ltd"})).toThrow();
    expect(()=>buildSelfAssessmentPeriod({...valid,form:"sa800"})).toThrow();
  });
  it("requires complete, valid tax-year dates",()=>{
    for(const changes of [{start:"2026-04-05"},{end:"2027-04-06"},{end:"2026-04-05"},{start:"2026-02-30"},{end:""}]){
      expect(()=>buildSelfAssessmentPeriod({...valid,...changes})).toThrow("full tax year");
    }
  });
  it("rejects missing practice and client scope",()=>{
    expect(()=>buildSelfAssessmentPeriod({...valid,tenantId:""})).toThrow("authorised client");
    expect(()=>buildSelfAssessmentPeriod({...valid,clientId:" "})).toThrow("authorised client");
  });
});
