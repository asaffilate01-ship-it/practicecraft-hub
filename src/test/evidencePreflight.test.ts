import {describe,it,expect} from "vitest";
import {evidenceHeaderMatches,matchesUploadRecord} from "@/lib/evidencePreflight";
const bytes=(s:string)=>new TextEncoder().encode(s);
const reference={id:"id",storage_path:"tenant/client/portal/receipt/id_file.pdf",filename:"file.pdf",size_bytes:12,mime_type:"application/pdf",request_id:null,document_type:"receipt",folder_path:"/portal/receipt"};
describe("portal evidence preflight",()=>{
  it("recognises PDF and image headers",()=>{
    expect(evidenceHeaderMatches("scan.pdf",bytes("%PDF-1.7"))).toBe(true);
    expect(evidenceHeaderMatches("scan.jpg",new Uint8Array([255,216,255]))).toBe(true);
    expect(evidenceHeaderMatches("scan.png",new Uint8Array([137,80,78,71,13,10,26,10]))).toBe(true);
    expect(evidenceHeaderMatches("scan.webp",bytes("RIFF0000WEBP"))).toBe(true);
  });
  it("rejects mismatched and truncated headers",()=>{
    expect(evidenceHeaderMatches("scan.pdf",bytes("<html>"))).toBe(false);
    expect(evidenceHeaderMatches("scan.png",new Uint8Array([137,80]))).toBe(false);
    expect(evidenceHeaderMatches("scan.exe",bytes("%PDF-1.7"))).toBe(false);
  });
  it("recognises office container hints but not arbitrary binaries",()=>{
    expect(evidenceHeaderMatches("file.docx",new Uint8Array([80,75,3,4]))).toBe(true);
    expect(evidenceHeaderMatches("file.xls",new Uint8Array([208,207,17,224,161,177,26,225]))).toBe(true);
    expect(evidenceHeaderMatches("file.xlsx",bytes("plain text"))).toBe(false);
  });
  it("accepts text CSV and rejects NUL bytes and UTF-16 BOM",()=>{
    expect(evidenceHeaderMatches("file.csv",bytes("Date,Amount\n2026-12-01,10"))).toBe(true);
    expect(evidenceHeaderMatches("file.csv",new Uint8Array([65,0,66]))).toBe(false);
    expect(evidenceHeaderMatches("file.csv",new Uint8Array([255,254,65]))).toBe(false);
  });
  it("matches all original document metadata fields",()=>{
    expect(matchesUploadRecord(reference,{...reference})).toBe(true);
    expect(matchesUploadRecord(reference,null)).toBe(false);
    for(const changed of [{id:"other"},{storage_path:"other"},{size_bytes:13},{request_id:"other"},{filename:"other.pdf"},{mime_type:"text/csv"},{document_type:"invoice"},{folder_path:"/portal/invoice"}])expect(matchesUploadRecord(reference,{...reference,...changed})).toBe(false);
  });
});
