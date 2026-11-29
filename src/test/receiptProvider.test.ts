// @vitest-environment node
import {describe,it,expect,vi} from "vitest";
import {receiptBinding,matchesReceiptImage,buildReceiptProviderRequest,parseReceiptProviderResponse,extractReceipt} from "../../supabase/functions/_shared/receiptProvider.ts";
const tenant="00000000-0000-4000-8000-000000000001";
const other="00000000-0000-4000-8000-000000000002";
const config={provider:"openai",model:"gpt-4.1-mini",apiKey:"test-only-not-a-credential",approvalRef:"approved-test-policy",approved:true};
const binding=receiptBinding(JSON.stringify({[tenant]:config}),tenant);
const jpeg=new Uint8Array([255,216,255,224,0,0]);
const receipt={supplier_name:"Example supplier",invoice_number:null,receipt_date:"2026-11-01",currency:"GBP",subtotal_pence:1000,vat_pence:200,total_pence:1200,confidence:"medium"};
const response=(patch:Record<string,unknown>={})=>({id:"resp_test",status:"completed",model:"gpt-4.1-mini",output:[{type:"message",role:"assistant",status:"completed",content:[{type:"output_text",text:JSON.stringify({...receipt,...patch})}]}]});
describe("Independent receipt vision provider",()=>{
  it("requires an explicitly approved binding for the exact tenant",()=>{
    expect(binding.provider).toBe("openai");
    for(const raw of [undefined,"invalid","null","[]",JSON.stringify({[other]:config}),JSON.stringify({[tenant]:{...config,approved:false}}),JSON.stringify({[tenant]:{...config,provider:"unknown"}}),JSON.stringify({[tenant]:{...config,apiKey:""}}),JSON.stringify({[tenant]:{...config,model:"https://other.example"}}),JSON.stringify({[tenant]:{...config,approvalRef:""}})])expect(()=>receiptBinding(raw,tenant)).toThrow(/not configured/);
  });
  it("checks image signatures rather than trusting file extensions or MIME alone",()=>{
    expect(matchesReceiptImage(jpeg,"image/jpeg")).toBe(true);
    expect(matchesReceiptImage(new Uint8Array([137,80,78,71,13,10,26,10]),"image/png")).toBe(true);
    expect(matchesReceiptImage(new Uint8Array([82,73,70,70,0,0,0,0,87,69,66,80]),"image/webp")).toBe(true);
    expect(matchesReceiptImage(jpeg,"image/png")).toBe(false);
    expect(matchesReceiptImage(jpeg,"application/pdf")).toBe(false);
    expect(matchesReceiptImage(new Uint8Array([0,0,0,0]),"image/jpeg")).toBe(false);
  });
  it("builds a bounded structured extraction without account details or tools",()=>{
    const body=buildReceiptProviderRequest(binding.model,"image/jpeg","AA");
    expect(body.store).toBe(false);
    expect(body.max_output_tokens).toBe(1400);
    expect(body.text.format.strict).toBe(true);
    expect(body.text.format.schema.required).toContain("vat_pence");
    expect(body.input[0].content[1]).toMatchObject({type:"input_image",image_url:"data:image/jpeg;base64,AA"});
    expect(body).not.toHaveProperty("tools");
    expect(JSON.stringify(body)).not.toContain(binding.apiKey);
    expect(JSON.stringify(body)).not.toContain(tenant);
  });
  it("returns only validated GBP amounts and explicit provider provenance",()=>{
    expect(parseReceiptProviderResponse(response())).toEqual({extraction:receipt,responseId:"resp_test",model:"gpt-4.1-mini"});
    expect(parseReceiptProviderResponse(response({vat_pence:0,subtotal_pence:1200})).extraction.vat_pence).toBe(0);
    expect(parseReceiptProviderResponse(response({receipt_date:null})).extraction.receipt_date).toBeNull();
  });
  it("rejects omitted amounts, inconsistent VAT, guessed currency and malformed dates",()=>{
    for(const patch of [{vat_pence:null},{vat_pence:undefined},{subtotal_pence:null},{total_pence:null},{total_pence:1200.5},{total_pence:1201},{subtotal_pence:0,vat_pence:1200},{vat_pence:-1},{currency:"USD"},{currency:null},{supplier_name:null},{receipt_date:"2026-02-30"},{invoice_number:"x".repeat(181)},{suggested_account_code:"4000"}])expect(()=>parseReceiptProviderResponse(response(patch))).toThrow();
  });
  it("rejects incomplete, refusal, malformed and tool-bearing responses",()=>{
    for(const value of [null,{...response(),status:"incomplete"},{...response(),id:"bad"}, {...response(),output:[{type:"message",role:"assistant",status:"completed",content:[{type:"refusal",refusal:"No"}]}]}, {...response(),output:[{type:"function_call"}]}, {...response(),output:[{type:"message",role:"assistant",status:"completed",content:[{type:"output_text",text:"invalid"}]}]}])expect(()=>parseReceiptProviderResponse(value)).toThrow();
  });
  it("uses only the fixed HTTPS endpoint and never retries or falls back",async()=>{
    const fetcher=vi.fn(async (_url:RequestInfo|URL,_init?:RequestInit)=>new Response(JSON.stringify(response()),{status:200}));
    expect((await extractReceipt(binding,"image/jpeg",jpeg,fetcher)).extraction.total_pence).toBe(1200);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][0]).toBe("https://api.openai.com/v1/responses");
    expect(fetcher.mock.calls[0][1]?.redirect).toBe("error");
    const limit=vi.fn(async()=>new Response("",{status:429}));
    await expect(extractReceipt(binding,"image/jpeg",jpeg,limit)).rejects.toMatchObject({status:429});
    expect(limit).toHaveBeenCalledTimes(1);
    const invalidImage=vi.fn(async()=>new Response(""));
    await expect(extractReceipt(binding,"image/png",jpeg,invalidImage)).rejects.toMatchObject({status:400});
    expect(invalidImage).not.toHaveBeenCalled();
  });
});
