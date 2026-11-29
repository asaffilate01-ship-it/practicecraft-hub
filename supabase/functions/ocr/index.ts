import { createClient } from "npm:@supabase/supabase-js@2.57.2";
import { AccessError, requireStaff, requirePermissions, requireClient, uuid } from "../_shared/access.ts";
import { assertFinancialPdfSource, extractFinancialPdf, financialPdfBinding, MAX_FINANCIAL_PDF_BYTES, PDF_SCHEMA } from "../_shared/financialPdf.ts";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Content-Type":"application/json",
  "Cache-Control":"no-store",
};
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
async function boundedBody(req:Request){
  if(!req.body)throw new AccessError("JSON body required.",400);
  const reader=req.body.getReader();
  const decoder=new TextDecoder();
  let size=0,text="";
  try{
    for(;;){
      const part=await reader.read();
      if(part.done)break;
      size+=part.value.byteLength;
      if(size>2048){await reader.cancel();throw new AccessError("Request too large.",413);}
      text+=decoder.decode(part.value,{stream:true});
    }
    text+=decoder.decode();
    return JSON.parse(text);
  }catch(e){if(e instanceof AccessError)throw e;throw new AccessError("Invalid request.",400);}
  finally{reader.releaseLock();}
}

Deno.serve(async(req)=>{
  if(req.method==="OPTIONS")return new Response(null,{headers});
  try{
    const auth=req.headers.get("Authorization");
    if(!auth?.startsWith("Bearer "))throw new AccessError("Authentication required.",401);
    const token=auth.slice(7);
    const db=createClient(Deno.env.get("SUPABASE_URL")??"",Deno.env.get("SUPABASE_ANON_KEY")??Deno.env.get("SUPABASE_PUBLISHABLE_KEY")??"",{global:{headers:{Authorization:auth}},auth:{persistSession:false}});
    const actor=await requireStaff(db,token);
    const url=new URL(req.url);
    const subPath=url.pathname.split("/").filter(Boolean).slice(1).join("/");
    if(req.method==="POST"&&subPath==="financial-pdf/preview"){
      await requirePermissions(db,actor,["documents.view","accounts.view","accounts.prepare","ocr.view"]);
      const input=await boundedBody(req);
      if(!input||typeof input!=="object"||Array.isArray(input)||Object.keys(input).length!==4||
         typeof input.clientId!=="string"||!uuid.test(input.clientId)||typeof input.documentId!=="string"||!uuid.test(input.documentId)||
         typeof input.updatedAt!=="string"||input.updatedAt.length>60||input.providerConsent!=="openai_financial_pdf_v1")throw new AccessError("Confirm the source document and approved PDF provider.",400);
      const clientId=input.clientId,documentId=input.documentId;
      await requireClient(db,actor.tenantId,clientId);
      const columns="id,tenant_id,client_id,document_type,folder_path,mime_type,size_bytes,status,storage_path,updated_at" as const;
      const source=await db.from("documents").select(columns).eq("tenant_id",actor.tenantId).eq("client_id",clientId).eq("id",documentId).single();
      if(source.error||!source.data||source.data.updated_at!==input.updatedAt)throw new AccessError("Document changed or unavailable.",409);
      assertFinancialPdfSource(source.data,actor.tenantId,clientId,documentId);
      // This approval is separate from the receipt-only provider binding.
      const binding=financialPdfBinding(Deno.env.get("TAXLOUNGE_FINANCIAL_PDF_CONNECTIONS_JSON"),actor.tenantId);
      const downloaded=await db.storage.from("client-documents").download(source.data.storage_path);
      if(downloaded.error||!downloaded.data||downloaded.data.size!==source.data.size_bytes||downloaded.data.size>MAX_FINANCIAL_PDF_BYTES)throw new AccessError("Source PDF could not be verified.",409);
      const bytes=new Uint8Array(await downloaded.data.arrayBuffer());
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
      const before=await requireStaff(db,token);
      if(before.userId!==actor.userId||before.tenantId!==actor.tenantId)throw new AccessError("Practice context changed.",403);
      await requirePermissions(db,before,["documents.view","accounts.view","accounts.prepare","ocr.view"]);
      const result=await extractFinancialPdf(binding,bytes);
      const after=await requireStaff(db,token);
      if(after.userId!==actor.userId||after.tenantId!==actor.tenantId)throw new AccessError("Practice context changed.",403);
      await requirePermissions(db,after,["documents.view","accounts.view","accounts.prepare","ocr.view"]);
      const fresh=await db.from("documents").select(columns).eq("tenant_id",actor.tenantId).eq("client_id",clientId).eq("id",documentId).single();
      if(fresh.error||!fresh.data||JSON.stringify(fresh.data)!==JSON.stringify(source.data))throw new AccessError("Source changed during extraction. Review the current document.",409);
      // Read-only workpaper; model output never creates or changes any record.
      return json({source:{documentId,clientId,updatedAt:source.data.updated_at,sha256:hash},extraction:result.extraction,provenance:{provider:"openai",model:result.model,responseId:result.responseId,approvalRef:binding.approvalRef,schema:PDF_SCHEMA,advisoryOnly:true}});
    }

    // Keep the legacy inspection routes but never accept caller-defined
    // accounting lines or perform the old non-transactional journal writes.
    await requirePermissions(db,actor,["documents.view","ledger.view","ocr.view"]);
    if(req.method==="POST"&&/^ledger\/suggestions\/[^/]+\/(approve|reject)$/.test(subPath)){
      return json({error:"Legacy suggestion mutations are retired. Use the supervised receipt review queue or reconcile the historical record manually.",reviewPath:"/receipt-reviews"},410);
    }
    const clientId=url.searchParams.get("clientId");
    if(clientId)await requireClient(db,actor.tenantId,clientId);
    const status=url.searchParams.get("status");
    if(status&&(!/^[a-z_]{1,40}$/.test(status)))throw new AccessError("Invalid status filter.",400);
    if(req.method==="GET"&&subPath==="jobs"){
      let query=db.from("ocr_jobs").select("id,tenant_id,client_id,document_id,provider,status,attempt_count,created_at,updated_at").eq("tenant_id",actor.tenantId);
      if(clientId)query=query.eq("client_id",clientId);
      if(status)query=query.eq("status",status);
      const result=await query.order("created_at",{ascending:false}).limit(100);
      if(result.error)throw new AccessError("OCR history unavailable.",503);
      return json(result.data);
    }
    const job=subPath.match(/^jobs\/([^/]+)$/);
    if(req.method==="GET"&&job){
      if(!uuid.test(job[1]))throw new AccessError("Invalid job ID.",400);
      let query=db.from("ocr_jobs").select("id,tenant_id,client_id,document_id,provider,status,attempt_count,created_at,updated_at").eq("tenant_id",actor.tenantId).eq("id",job[1]);
      if(clientId)query=query.eq("client_id",clientId);
      const result=await query.maybeSingle();
      if(result.error||!result.data)throw new AccessError("OCR record unavailable.",404);
      return json(result.data);
    }
    if(req.method==="GET"&&subPath==="ledger/suggestions"){
      let query=db.from("ledger_suggestions").select("id,tenant_id,client_id,document_id,extraction_id,status,posted_journal_id,created_at,updated_at").eq("tenant_id",actor.tenantId);
      if(clientId)query=query.eq("client_id",clientId);
      if(status)query=query.eq("status",status);
      const result=await query.order("created_at",{ascending:false}).limit(100);
      if(result.error)throw new AccessError("Suggestion history unavailable.",503);
      return json(result.data);
    }
    return json({error:"Not found."},404);
  }catch(error){
    console.error("OCR request failed",error instanceof AccessError?error.status:500);
    return json({error:error instanceof AccessError?error.message:"OCR request unavailable."},error instanceof AccessError?error.status:500);
  }
});
