import {describe,it,expect} from "vitest";
import {feeInvoiceWindow,inspectFeeInvoice,previewFeeAmount} from "@/lib/feeAllocationPreview";
const entry={id:"time-1",client_id:"a",task_id:"task",date:"2026-12-02",duration_minutes:30,is_billable:true,rate_pence:12000,status:"approved"};
const task={id:"task",client_id:"a"};
const invoice={id:"inv",client_id:"a",issue_date:"2026-12-03",status:"sent",subtotal:100,vat_amount:20,total:120,amount_paid:0};
const line={id:"line",invoice_id:"inv",description:"Bookkeeping",quantity:1,unit_price:100,vat_rate:20,line_total:100};
describe("fee allocation line comparison",()=>{
  it("reconciles issued invoice lines and exact recorded time value",()=>{
    expect(inspectFeeInvoice(entry,task,invoice,[line])).toEqual({timeValuePence:6000,lines:[{id:"line",description:"Bookkeeping",netPence:10000}]});
  });
  it("rejects drafts, cross-client records, invalid dates and unsupported windows",()=>{
    for(const change of [{status:"draft"},{client_id:"other"},{issue_date:"2026-02-30"},{issue_date:"2026-12-01"},{issue_date:"2027-05-01"}])expect(()=>inspectFeeInvoice(entry,task,{...invoice,...change},[line])).toThrow();
    expect(()=>inspectFeeInvoice({...entry,status:"draft"},task,invoice,[line])).toThrow();
    expect(()=>inspectFeeInvoice(entry,{...task,client_id:"other"},invoice,[line])).toThrow();
  });
  it("rejects incomplete, duplicate, foreign and inconsistent invoice lines",()=>{
    for(const lines of [[],[line,line],[{...line,invoice_id:"other"}],[{...line,line_total:99}]])expect(()=>inspectFeeInvoice(entry,task,invoice,lines)).toThrow();
    expect(()=>inspectFeeInvoice(entry,task,{...invoice,total:119},[line])).toThrow();
    expect(()=>inspectFeeInvoice(entry,task,{...invoice,amount_paid:121},[line])).toThrow();
  });
  it("preserves zero VAT and rejects inconsistent paid status",()=>{
    expect(inspectFeeInvoice(entry,task,{...invoice,vat_amount:0,total:100},[{...line,vat_rate:0}]).timeValuePence).toBe(6000);
    expect(()=>inspectFeeInvoice(entry,task,{...invoice,status:"paid"},[line])).toThrow();
  });
  it("limits hypothetical amounts to recorded time and line net bounds",()=>{
    expect(previewFeeAmount(6000,10000,"60")).toBe(6000);
    for(const amount of ["0","60.01","1.001","-1","abc"])expect(()=>previewFeeAmount(6000,10000,amount)).toThrow();
    expect(()=>previewFeeAmount(6000,1000,"10.01")).toThrow();
  });
  it("uses a bounded 90-day window across calendar years",()=>{
    expect(feeInvoiceWindow("2026-12-02")).toEqual({from:"2026-12-02",to:"2027-03-02"});
    expect(()=>feeInvoiceWindow("2026-02-30")).toThrow();
  });
});
