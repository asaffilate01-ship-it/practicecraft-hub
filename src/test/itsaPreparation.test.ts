import { describe,it,expect } from "vitest";
import { buildItsaQuarterlyDraft,buildItsaDeclarationDraft,previewItsaProfit } from "@/lib/itsaPreparation";
const form={client_id:"c",obligation_id:"o",update_type:"quarterly",income:"10.01",expenses:"12.02"};
const obligation={id:"o",client_id:"c",status:"open",obligation_type:"quarterly"};
describe("MTD income tax preparation",()=>{
  it("preserves exact pence and a trading loss in a local draft",()=>{
    expect(buildItsaQuarterlyDraft("t",form,obligation)).toMatchObject({total_income_pence:1001,total_expenses_pence:1202,net_profit_pence:-201,status:"draft",obligation_id:"o"});
  });
  it("rejects absent, mismatched, closed and nonquarterly obligations",()=>{
    expect(()=>buildItsaQuarterlyDraft("t",{...form,obligation_id:""},obligation)).toThrow();
    expect(()=>buildItsaQuarterlyDraft("t",form,{...obligation,client_id:"other"})).toThrow();
    expect(()=>buildItsaQuarterlyDraft("t",form,{...obligation,status:"fulfilled"})).toThrow();
    expect(()=>buildItsaQuarterlyDraft("t",{...form,update_type:"eops"},obligation)).toThrow();
  });
  it("rejects empty, malformed and overprecision amounts",()=>{
    for(const income of ["","1.001","1e2","12abc","-5"])expect(()=>buildItsaQuarterlyDraft("t",{...form,income},obligation)).toThrow();
    expect(previewItsaProfit("","0")).toBe("—");
    expect(previewItsaProfit("0.30","0.10")).toBe("£0.20");
  });
  it("records explicit zero tax as draft only and rejects invalid tax years",()=>{
    const declaration={client_id:"c",tax_year:"2026-27",total_income:"0",total_deductions:"0",total_tax_due:"0"};
    expect(buildItsaDeclarationDraft("t",declaration)).toMatchObject({status:"draft",declaration_accepted:false,total_tax_due_pence:0});
    expect(()=>buildItsaDeclarationDraft("t",{...declaration,tax_year:"2026-28"})).toThrow();
    expect(()=>buildItsaDeclarationDraft("t",{...declaration,total_tax_due:""})).toThrow();
  });
});
