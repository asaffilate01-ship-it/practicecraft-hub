import {describe,expect,it} from "vitest";
import {invoicePaymentTarget} from "@/lib/invoiceBankCandidates";
const invoice={is_posted:true,reference:"SI-test",entry_date:"2026-11-01"};
const sales=[{debit:120.01,credit:0,chart_of_accounts:{code:"1100",account_type:"asset"}},{debit:0,credit:120.01,chart_of_accounts:{code:"4000",account_type:"income"}}];
describe("posted invoice payment search",()=>{
  it("derives the exact incoming gross amount and bounded date window",()=>{
    expect(invoicePaymentTarget(invoice,sales)).toEqual({amountPence:12001,from:"2026-11-01",to:"2027-01-30"});
  });
  it("uses the outgoing creditor amount for purchases",()=>{
    expect(invoicePaymentTarget({...invoice,reference:"PI-test"},[{debit:80,credit:0,chart_of_accounts:{code:"5000",account_type:"expense"}},{debit:0,credit:80,chart_of_accounts:{code:"2000",account_type:"liability"}}]).amountPence).toBe(-8000);
  });
  it("refuses drafts, petty cash, invalid dates and unsupported control lines",()=>{
    for(const changed of [{is_posted:false},{reference:"PC-test"},{entry_date:"2026-02-30"}])expect(()=>invoicePaymentTarget({...invoice,...changed},sales)).toThrow();
    expect(()=>invoicePaymentTarget(invoice,[{...sales[0],chart_of_accounts:{code:"1100",account_type:"expense"}},sales[1]])).toThrow();
  });
  it("refuses unbalanced, incomplete and repeated control lines",()=>{
    expect(()=>invoicePaymentTarget(invoice,[sales[0]])).toThrow();
    expect(()=>invoicePaymentTarget(invoice,[sales[0],{...sales[1],chart_of_accounts:null}])).toThrow();
    expect(()=>invoicePaymentTarget(invoice,[{...sales[0],debit:60},{...sales[0],debit:60.01},sales[1]])).toThrow();
  });
});
