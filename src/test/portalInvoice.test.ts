import {describe,it,expect} from "vitest";
import {portalInvoiceBalance,inspectPortalInvoice,portalInvoiceDate} from "@/lib/portalInvoice";
const invoice={id:"invoice",status:"sent",issue_date:"2026-12-01",due_date:null,subtotal:100,vat_amount:20,total:120,amount_paid:20};
const line={id:"line",invoice_id:"invoice",description:"Service",quantity:1,unit_price:100,vat_rate:20,line_total:100};
describe("portal invoice protection",()=>{
  it("calculates exact recorded balance",()=>expect(portalInvoiceBalance(invoice)).toEqual({total:12000,paid:2000,outstanding:10000,canPay:true}));
  it("rejects draft, cancelled and inconsistent paid records",()=>{
    for(const change of [{status:"draft"},{status:"cancelled"},{status:"paid"},{amount_paid:121},{total:120.001}])expect(()=>portalInvoiceBalance({...invoice,...change})).toThrow();
  });
  it("withholds payment when paid or below minimum",()=>{
    expect(portalInvoiceBalance({...invoice,status:"paid",amount_paid:120}).canPay).toBe(false);
    expect(portalInvoiceBalance({...invoice,amount_paid:119.51}).canPay).toBe(false);
  });
  it("reconciles full invoice and rejects missing, duplicate or mismatched lines",()=>{
    expect(inspectPortalInvoice(invoice,[line])).toMatchObject({net:10000,vat:2000,outstanding:10000});
    for(const lines of [[],[line,line],[{...line,invoice_id:"other"}],[{...line,line_total:99}]])expect(()=>inspectPortalInvoice(invoice,lines)).toThrow();
  });
  it("preserves missing dates and rejects impossible dates",()=>{
    expect(portalInvoiceDate(null)).toBe("Not recorded");
    expect(portalInvoiceDate("2026-12-01")).toBe("1 Dec 2026");
    expect(()=>portalInvoiceBalance({...invoice,due_date:"2026-02-30"})).toThrow();
  });
});
