import {describe,it,expect} from "vitest";
import {receiptPaymentTarget} from "@/lib/receiptBankCandidates";
const receipt={supplier_name:"Supplier",currency:"GBP",receipt_date:"2026-12-01",total_gross_pence:12001,total_net_pence:10001,total_vat_pence:2000};
describe("receipt payment review candidates",()=>{
  it("derives exact outgoing amount and seven-day window across months",()=>{
    expect(receiptPaymentTarget(receipt)).toEqual({amountPence:-12001,from:"2026-11-24",to:"2026-12-08"});
  });
  it("rejects missing source fields and invalid dates",()=>{
    for(const changes of [{supplier_name:" "},{receipt_date:null},{receipt_date:"2026-02-30"},{currency:"USD"}])expect(()=>receiptPaymentTarget({...receipt,...changes})).toThrow();
  });
  it("rejects inconsistent or missing receipt amounts",()=>{
    for(const changes of [{total_net_pence:10000},{total_gross_pence:null},{total_vat_pence:-1},{total_gross_pence:12001.1}])expect(()=>receiptPaymentTarget({...receipt,...changes})).toThrow();
  });
  it("supports valid no-VAT receipts and year boundaries",()=>{
    expect(receiptPaymentTarget({...receipt,receipt_date:"2027-01-01",total_net_pence:12001,total_vat_pence:0})).toEqual({amountPence:-12001,from:"2026-12-25",to:"2027-01-08"});
  });
});
