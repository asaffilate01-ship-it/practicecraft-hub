import {describe,it,expect} from "vitest";
import {bankReviewSignals,type BankReviewRow} from "@/lib/bankReviewSignals";
const row:BankReviewRow={id:"a",bank_connection_id:"bank",client_id:"client",transaction_date:"2026-11-30",description:"Supplier",amount_pence:-1000,reference:"A",categorisation_status:"uncategorised",journal_entry_id:null,confirmed_account_id:null};
describe("bank review signals",()=>{
  it("identifies potential duplicate groups without changing rows",()=>{
    const other={...row,id:"b",description:" supplier "};
    expect(bankReviewSignals([row,other])).toEqual([{kind:"duplicate_candidate",ids:["a","b"],label:"Same account, date, amount, description and reference"}]);
    expect(row.categorisation_status).toBe("uncategorised");
  });
  it("does not group different clients, accounts, references, dates or directions",()=>{
    for(const changes of [{client_id:"other"},{bank_connection_id:"other"},{reference:"B"},{transaction_date:"2026-11-29"},{amount_pence:1000}])expect(bankReviewSignals([row,{...row,id:"b",...changes}])).toEqual([]);
  });
  it("flags missing recorded journal and category independently",()=>{
    expect(bankReviewSignals([{...row,categorisation_status:"posted"}]).map(s=>s.kind)).toEqual(["missing_journal","missing_category"]);
    expect(bankReviewSignals([{...row,categorisation_status:"posted",journal_entry_id:"j",confirmed_account_id:"c"}])).toEqual([]);
  });
  it("does not treat invalid amounts as matching candidates",()=>{
    expect(bankReviewSignals([{...row,amount_pence:0},{...row,id:"b",amount_pence:NaN}]).map(s=>s.kind)).toEqual(["invalid_amount","invalid_amount"]);
  });
});
