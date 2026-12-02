import {describe,it,expect} from "vitest";
import {invoiceReport,timeReport,reportDateRange} from "@/lib/practiceReporting";
const invoice={subtotal:100,vat_amount:20,total:120,amount_paid:20,status:"sent",due_date:"2026-11-01"};
describe("practice reporting precision",()=>{
  it("converts pounds once and separates VAT, receipts and balances",()=>{
    expect(invoiceReport([invoice],"2026-12-02")).toMatchObject({issuedNetPence:10000,issuedGrossPence:12000,recordedPaidPence:2000,outstandingPence:10000,overduePence:10000,age:[0,10000,0,0]});
  });
  it("excludes drafts and cancelled invoices and includes partial settlements",()=>{
    expect(invoiceReport([{...invoice,status:"draft",amount_paid:0},{...invoice,status:"cancelled",amount_paid:0},{...invoice,status:"partially_paid",due_date:null}],"2026-12-02")).toMatchObject({issuedCount:1,unknownDuePence:10000,recordedPaidPence:2000});
  });
  it("rejects inconsistent financial records",()=>{
    for(const change of [{total:120.001},{amount_paid:121},{status:"paid"},{subtotal:99},{amount_paid:NaN}])expect(()=>invoiceReport([{...invoice,...change}],"2026-12-02")).toThrow();
  });
  it("values rated time in integer pence without inventing staff costs",()=>{
    expect(timeReport([{duration_minutes:30,is_billable:true,rate_pence:15001},{duration_minutes:20,is_billable:true,rate_pence:null},{duration_minutes:10,is_billable:false,rate_pence:null}])).toEqual({minutes:60,billableMinutes:50,ratedMinutes:30,unratedMinutes:20,recordedValuePence:7501});
  });
  it("refuses invalid duration, rates and date ranges",()=>{
    expect(()=>timeReport([{duration_minutes:-1,is_billable:true,rate_pence:100}])).toThrow();
    expect(()=>timeReport([{duration_minutes:5,is_billable:true,rate_pence:1.1}])).toThrow();
    expect(()=>reportDateRange("2026-02-30","2026-12-02")).toThrow();
    expect(()=>reportDateRange("2024-01-01","2026-12-02")).toThrow();
    expect(reportDateRange("2026-12-01","2026-12-02")).toEqual({from:"2026-12-01",to:"2026-12-02"});
  });
});
