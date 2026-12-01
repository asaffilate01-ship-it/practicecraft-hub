import { describe,it,expect } from "vitest";
import { calculateBillingDraft, calculateBillingLine, validateBillingDates, billingSummary } from "@/lib/billingIntegrity";
const line={description:"Bookkeeping",quantity:"1",unit_price:"10.05",vat_rate:"0"};
describe("billing draft and recorded balance integrity",()=>{
  it("preserves zero VAT in the saved line and header",()=>{
    const result=calculateBillingDraft([line]);
    expect(result.items[0]).toMatchObject({quantity:1,unit_price:10.05,vat_rate:0,line_total:10.05});
    expect(result).toMatchObject({subtotal:10.05,vatAmount:0,total:10.05});
  });
  it("rounds fractional quantity and VAT at line level in integer pence",()=>{
    const result=calculateBillingDraft([{...line,quantity:"1.50",unit_price:"0.99",vat_rate:"20"},{...line,unit_price:"0.03",vat_rate:"20"}]);
    expect(result).toMatchObject({subtotal:1.52,vatAmount:0.31,total:1.83});
  });
  it("rejects incomplete, malformed or invalid lines rather than dropping them",()=>{
    for(const changes of [{description:" "},{quantity:"0"},{unit_price:"1e3"},{unit_price:"1.001"},{vat_rate:""},{vat_rate:"101"},{unit_price:"-1"},{quantity:"10001"}])expect(()=>calculateBillingDraft([line,{...line,...changes}])).toThrow();
    expect(()=>calculateBillingLine({...line,quantity:"10000",unit_price:"999999999.99"})).toThrow();
  });
  it("validates issue and due dates",()=>{
    expect(()=>validateBillingDates("2026-12-01","2026-12-31")).not.toThrow();
    expect(()=>validateBillingDates("2026-12-01","2026-11-30")).toThrow();
    expect(()=>validateBillingDates("2026-02-30","")).toThrow();
  });
  it("counts partial receipts and derives overdue balances from dates",()=>{
    expect(billingSummary([{status:"sent",total:100,amount_paid:25,due_date:"2026-11-30"},{status:"paid",total:20,amount_paid:20,due_date:null},{status:"draft",total:30,amount_paid:0,due_date:null}],"2026-12-01")).toEqual({outstanding:7500,received:4500,overdue:7500});
  });
  it("rejects inconsistent paid status and excessive payments",()=>{
    expect(()=>billingSummary([{status:"paid",total:100,amount_paid:0,due_date:null}],"2026-12-01")).toThrow();
    expect(()=>billingSummary([{status:"sent",total:100,amount_paid:101,due_date:null}],"2026-12-01")).toThrow();
  });
});
