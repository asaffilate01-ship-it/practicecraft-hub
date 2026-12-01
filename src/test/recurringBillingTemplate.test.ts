import {describe,it,expect} from "vitest";
import {buildRecurringTemplate} from "@/lib/billingIntegrity";
const input={tenantId:"practice",clientId:"client",description:"Monthly bookkeeping",amount:"100.05",vatRate:"20",frequency:"monthly",startDate:"2026-12-01"};
describe("inactive recurring fee preparation",()=>{
  it("saves exact net and gross whole pence but does not activate a schedule",()=>{
    expect(buildRecurringTemplate(input)).toMatchObject({tenant_id:"practice",client_id:"client",net_amount_pence:10005,total_pence:12006,vat_rate:20,is_active:false,next_issue_date:"2026-12-01"});
  });
  it("preserves zero VAT",()=>{
    expect(buildRecurringTemplate({...input,vatRate:"0"})).toMatchObject({vat_rate:0,total_pence:10005,is_active:false});
  });
  it("rejects invalid scope, unsupported schedule and malformed inputs",()=>{
    for(const change of [{tenantId:""},{clientId:""},{frequency:"daily"},{startDate:"2026-02-30"},{amount:"-1"},{amount:"1.001"},{vatRate:"101"},{description:" "}])expect(()=>buildRecurringTemplate({...input,...change})).toThrow();
  });
});
