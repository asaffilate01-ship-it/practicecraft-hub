// @vitest-environment node
import {describe,it,expect,vi} from "vitest";
import {readFileSync} from "node:fs";
import {assertFinancialPdfSource,financialPdfCategory,matchesPdf,financialPdfBinding,buildFinancialPdfRequest,parseFinancialPdfResponse,extractFinancialPdf,validateFinancialPdfExtract,PDF_SCHEMA,type FinancialPdfSource} from "../../supabase/functions/_shared/financialPdf.ts";
import {validatePdfPreview,buildPdfEvidenceCsv} from "@/lib/financialPdfReview";

const tenant="00000000-0000-4000-8000-000000000001";
const client="00000000-0000-4000-8000-000000000002";
const doc="00000000-0000-4000-8000-000000000003";
const other="00000000-0000-4000-8000-000000000004";
const updatedAt="2026-11-29T00:00:00Z";
const source:FinancialPdfSource={id:doc,tenant_id:tenant,client_id:client,document_type:"other",folder_path:"/portal/prior_accounts",mime_type:"application/pdf",size_bytes:200,status:"pending",storage_path:tenant+"/"+client+"/portal/file.pdf",updated_at:updatedAt};
const cell={page:2,section:"Balance sheet",label:"Cash at bank",column:"2025",printed_amount:"1,000"};
const extraction={kind:"financial_statements",period_label:"Year ended 31 March 2025",currency_label:"GBP",unit_label:"£",partial:false,rows:[cell,{...cell,label:"Creditors",printed_amount:"(500)"}]};
const response=(value:unknown=extraction)=>({id:"resp_test",model:"gpt-4.1-mini",status:"completed",output:[{type:"message",role:"assistant",status:"completed",content:[{type:"output_text",text:JSON.stringify(value)}]}]});
const expected={documentId:doc,clientId:client,updatedAt};
const preview={source:{...expected,sha256:"a".repeat(64)},extraction,provenance:{provider:"openai",model:"gpt-4.1-mini",responseId:"resp_test",approvalRef:"test approval",schema:PDF_SCHEMA,advisoryOnly:true}};
const config={provider:"openai",model:"gpt-4.1-mini",apiKey:"mock-only",approvalRef:"test approval",approved:true};
const pdf=new TextEncoder().encode("%PDF-1.7\n");
describe("Financial PDF evidence workpapers",()=>{
  it("accepts only scoped, supported and non-archived evidence PDFs",()=>{
    expect(()=>assertFinancialPdfSource(source,tenant,client,doc)).not.toThrow();
    expect(financialPdfCategory({...source,folder_path:"/staff/trial_balance"})).toBe("trial_balance");
    expect(financialPdfCategory({...source,folder_path:"/",document_type:"accounts"})).toBe("prior_accounts");
    for(const patch of [{client_id:other},{tenant_id:other},{id:other},{document_type:"receipt"},{folder_path:"/portal/other"},{folder_path:"/portal/prior_accounts/extra"},{mime_type:"image/png"},{status:"archived"},{size_bytes:0},{size_bytes:5242881},{storage_path:tenant+"/"+other+"/file.pdf"},{storage_path:tenant+"/"+client+"/../file.pdf"}])expect(()=>assertFinancialPdfSource({...source,...patch},tenant,client,doc)).toThrow();
    expect(matchesPdf(pdf)).toBe(true);
    expect(matchesPdf(new Uint8Array([1,2,3,4,5,6,7,8]))).toBe(false);
  });
  it("requires a separate approved financial PDF tenant binding",()=>{
    expect(financialPdfBinding(JSON.stringify({[tenant]:config}),tenant).provider).toBe("openai");
    for(const raw of [undefined,"{}",JSON.stringify({[other]:config}),JSON.stringify({[tenant]:{...config,approved:false}})])expect(()=>financialPdfBinding(raw,tenant)).toThrow(/not configured/);
  });
  it("constructs a bounded structured PDF input without tools or identifiers",()=>{
    const body=buildFinancialPdfRequest("gpt-4.1-mini","AA");
    expect(body.store).toBe(false);expect(body.max_output_tokens).toBe(3000);
    expect(body.input[0].content[0]).toMatchObject({type:"input_file",file_data:"data:application/pdf;base64,AA"});
    expect(body.text.format.strict).toBe(true);expect(body).not.toHaveProperty("tools");
    expect(JSON.stringify(body)).not.toContain(tenant);
  });
  it("preserves printed values, units, column labels and page references",()=>{
    expect(parseFinancialPdfResponse(response()).extraction).toEqual(extraction);
    expect(validateFinancialPdfExtract({...extraction,partial:true,rows:[{...cell,printed_amount:"—"}]}).rows[0].printed_amount).toBe("—");
    expect(validateFinancialPdfExtract({...extraction,kind:"unrecognised",rows:[]})).toMatchObject({kind:"unrecognised",rows:[]});
  });
  it("rejects incomplete, duplicated, injected or contradictory result structures",()=>{
    for(const value of [{...extraction,kind:["financial_statements"]},{...extraction,rows:[]},{...extraction,rows:[cell,{...cell,printed_amount:"2,000"}]},{...extraction,rows:[{...cell,page:0}]},{...extraction,rows:[{...cell,printed_amount:"=SUM(1,2)"}]},{...extraction,rows:[{...cell,label:""}]},{...extraction,rows:Array.from({length:41},(_,i)=>({...cell,page:i+1}))},{...extraction,kind:"unrecognised"},{...extraction,extra:"unexpected"}])expect(()=>validateFinancialPdfExtract(value)).toThrow();
    expect(()=>parseFinancialPdfResponse({...response(),status:"incomplete"})).toThrow();
    expect(()=>parseFinancialPdfResponse({...response(),output:[{type:"function_call"}]})).toThrow();
  });
  it("validates source version, exact scope and model provenance on receipt",()=>{
    expect(validatePdfPreview(preview,expected).source.sha256).toBe("a".repeat(64));
    expect(()=>validatePdfPreview(preview,{...expected,clientId:other})).toThrow();
    expect(()=>validatePdfPreview(preview,{...expected,updatedAt:"changed"})).toThrow();
    expect(()=>validatePdfPreview({...preview,provenance:{...preview.provenance,advisoryOnly:false}},expected)).toThrow();
  });
  it("requires individual decisions and notes, neutralises spreadsheet formulas and never exports a TB import",()=>{
    const result=validatePdfPreview({...preview,extraction:{...extraction,rows:[{...cell,label:"=HYPERLINK(test)",printed_amount:"-100"},{...cell,label:"Other"}]}},expected);
    expect(()=>buildPdfEvidenceCsv(result,expected,["matches",undefined],"Reviewed original evidence.")).toThrow();
    expect(()=>buildPdfEvidenceCsv(result,expected,["exclude","exclude"],"Reviewed original evidence.")).toThrow();
    expect(()=>buildPdfEvidenceCsv(result,expected,["matches","exclude"],"short")).toThrow();
    const csv=buildPdfEvidenceCsv(result,expected,["matches","exclude"],"Reviewed original evidence.");
    expect(csv).toContain("'=HYPERLINK(test)");expect(csv).toContain("'-100");
    expect(csv).toContain("evidence_only_not_trial_balance");expect(csv).toContain('"exclude"');
    expect(csv).not.toContain("account_code,account_name");
  });
  it("does not retry provider failures or call a provider for invalid PDF bytes",async()=>{
    const binding=financialPdfBinding(JSON.stringify({[tenant]:config}),tenant);
    const fetcher=vi.fn(async (_url:RequestInfo|URL,_init?:RequestInit)=>new Response(JSON.stringify(response()),{status:200}));
    expect((await extractFinancialPdf(binding,pdf,fetcher)).extraction.rows).toHaveLength(2);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][0]).toBe("https://api.openai.com/v1/responses");
    const limit=vi.fn(async()=>new Response("",{status:429}));
    await expect(extractFinancialPdf(binding,pdf,limit)).rejects.toMatchObject({status:429});
    expect(limit).toHaveBeenCalledTimes(1);
    const invalid=vi.fn(async()=>new Response(""));
    await expect(extractFinancialPdf(binding,new Uint8Array([1]),invalid)).rejects.toMatchObject({status:400});
    expect(invalid).not.toHaveBeenCalled();
  });
  it("keeps legacy OCR journal writes retired and the PDF preview read-only",()=>{
    const api=readFileSync("supabase/functions/ocr/index.ts","utf8");
    expect(api).toContain("requireStaff(db,token)");
    expect(api).toContain('["documents.view","accounts.view","accounts.prepare","ocr.view"]');
    expect(api).toContain("TAXLOUNGE_FINANCIAL_PDF_CONNECTIONS_JSON");
    expect(api).toContain("410");
    expect(api).not.toContain('from("journal_entries")');
    expect(api).not.toContain('from("journal_lines")');
    expect(api).not.toContain(".insert(");
    expect(api).not.toContain(".update(");
  });
});
