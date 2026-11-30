import { describe, it, expect } from "vitest";
import { buildCt600Period } from "@/lib/ct600Preparation";
const valid={tenantId:"practice-a",clientId:"client-a",start:"2025-04-01",end:"2026-03-31",standard:"FRS 102 1A"};
describe("CT600 preparation period",()=>{
  it("uses an open accounting period while keeping tax status unstarted",()=>{
    expect(buildCt600Period(valid)).toEqual({tenant_id:"practice-a",client_id:"client-a",period_start:"2025-04-01",period_end:"2026-03-31",period_type:"ct600",accounts_standard:"FRS 102 1A",filing_deadline:null,status:"open",ct600_status:"not_started"});
  });
  it("rejects impossible or reversed dates",()=>{
    expect(()=>buildCt600Period({...valid,start:"2025-02-30"})).toThrow("valid accounting period");
    expect(()=>buildCt600Period({...valid,end:"2025-03-31"})).toThrow("valid accounting period");
  });
  it("rejects unsupported standards and missing scope",()=>{
    expect(()=>buildCt600Period({...valid,standard:"unknown"})).toThrow("supported accounts standard");
    expect(()=>buildCt600Period({...valid,clientId:""})).toThrow("authorised company");
  });
});
