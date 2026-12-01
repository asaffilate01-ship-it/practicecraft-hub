import {describe,it,expect} from "vitest";
import {inspectReceiptProvenance,sameReceiptCandidate} from "@/lib/receiptProvenance";
const hash="a".repeat(64);
const provenance={provider:"openai",schema:"taxlounge_receipt_v1",advisory_only:true,model:"gpt-4.1-mini",extracted_at:"2026-12-01T10:00:00Z",source_sha256:hash,approval_ref:"not returned",response_id:"not returned"};
const receipt={document_id:"a",client_id:"client",supplier_name:"Supplier Ltd",invoice_number:"INV-1",receipt_date:"2026-11-30",currency:"GBP",total_gross_pence:1200};
describe("receipt provenance and duplicate candidates",()=>{
  it("reports matching recorded hashes without exposing approval or response identifiers",()=>{
    expect(inspectReceiptProvenance(provenance,hash.toUpperCase())).toEqual({status:"recorded_match",provider:"OpenAI",model:"gpt-4.1-mini",extractedAt:provenance.extracted_at,sourceHash:hash});
  });
  it("distinguishes missing, inconsistent and unsupported provenance",()=>{
    expect(inspectReceiptProvenance(provenance,null).status).toBe("fingerprint_unavailable");
    expect(inspectReceiptProvenance(provenance,"b".repeat(64)).status).toBe("recorded_mismatch");
    for(const value of [null,[],{...provenance,advisory_only:false},{...provenance,source_sha256:"invalid"},{...provenance,provider:"unknown"}])expect(inspectReceiptProvenance(value,hash).status).toBe("unavailable");
  });
  it("identifies matching supplier, date and amount with stronger invoice reference evidence",()=>{
    expect(sameReceiptCandidate(receipt,{...receipt,document_id:"b",supplier_name:" supplier  ltd ",invoice_number:"inv-1"})).toBe("supplier_invoice_date_amount");
    expect(sameReceiptCandidate(receipt,{...receipt,document_id:"b",invoice_number:"other"})).toBe("supplier_date_amount");
  });
  it("does not confuse clients, the same document, other currencies or different amounts",()=>{
    for(const changes of [{client_id:"other"},{document_id:"a"},{currency:"USD"},{total_gross_pence:1201},{supplier_name:"Other"},{receipt_date:"2026-11-29"}])expect(sameReceiptCandidate(receipt,{...receipt,document_id:"b",...changes})).toBeNull();
  });
});
