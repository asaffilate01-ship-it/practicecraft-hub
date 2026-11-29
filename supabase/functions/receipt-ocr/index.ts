import { AccessError, requireStaff, requirePermissions, requireClient } from "../_shared/access.ts";
import { receiptBinding, matchesReceiptImage, extractReceipt } from "../_shared/receiptProvider.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Cache-Control": "no-store",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    if (req.method !== "POST") throw new AccessError("POST required", 405);
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) throw new AccessError("Authentication required", 401);
    const token = authHeader.slice(7);
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "",
      { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } }
    );
    const actor = await requireStaff(supabase, token);
    const userData = { user: { id: actor.userId } };

    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!serviceRoleKey) throw new AccessError("Receipt extraction writer is unavailable", 503);
    // The user-scoped client above remains authoritative for permissions, source
    // upload and client ownership. Service role is used ONLY for the validated
    // extraction row after those checks, never with the caller's JWT.
    const extractionWriter = createClient(
      Deno.env.get("SUPABASE_URL") ?? "", serviceRoleKey,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );

    const length = req.headers.get("Content-Length");
    if(length && (!/^\d+$/.test(length) || Number(length)>11*1024*1024))throw new AccessError("Receipt request exceeds size limit.",413);
    const formData = await req.formData();
    const file = formData.get("file") as File;
    const clientId = formData.get("client_id") as string;
    if (formData.get("provider_consent") !== "openai_receipt_v1" || formData.getAll("provider_consent").length !== 1) throw new AccessError("Confirm authorised receipt processing before extraction.",400);

    if (!file || !clientId || formData.getAll("file").length!==1 || formData.getAll("client_id").length!==1) throw new AccessError("One file and one client ID are required.",400);

    await requirePermissions(supabase, actor, ["documents.upload", "ledger.view", "ocr.view"]);
    await requireClient(supabase, actor.tenantId, clientId);
    if (!(file instanceof File) || !["image/jpeg", "image/png", "image/webp"].includes(file.type)
      || file.size === 0 || file.size > 10 * 1024 * 1024) throw new AccessError("Use a JPEG, PNG or WebP receipt up to 10 MB", 400);
    const binding = receiptBinding(Deno.env.get("TAXLOUNGE_RECEIPT_OCR_CONNECTIONS_JSON"),actor.tenantId);

    const arrayBuffer = await file.arrayBuffer();
    if (!matchesReceiptImage(new Uint8Array(arrayBuffer),file.type)) throw new AccessError("Receipt image format is invalid.",400);
    const digest = await crypto.subtle.digest("SHA-256", arrayBuffer);
    const sha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const { data: duplicate, error: duplicateError } = await supabase
      .from("document_fingerprints")
      .select("document_id")
      .eq("tenant_id", actor.tenantId)
      .eq("client_id", clientId)
      .eq("sha256", sha256)
      .limit(1);
    if (duplicateError) throw new AccessError("Duplicate evidence check unavailable; no provider request was made.",503);
    if (duplicate.length) {
      return new Response(JSON.stringify({ error: "This receipt is an exact duplicate of a document already uploaded for this client." }), {
        status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // The approved per-practice binding is server-only. Send the receipt,
    // not the client identifier, practice chart, permissions or arbitrary tools.
    const { extraction, responseId, model } = await extractReceipt(binding,file.type,new Uint8Array(arrayBuffer));
    const current = await requireStaff(supabase,token);
    if(current.userId!==actor.userId||current.tenantId!==actor.tenantId)throw new AccessError("Practice context changed.",403);
    await requirePermissions(supabase,current,["documents.upload","ledger.view","ocr.view"]);
    await requireClient(supabase,current.tenantId,clientId);
    const provenance = {provider:"openai",model,requested_model:binding.model,response_id:responseId,approval_ref:binding.approvalRef,source_sha256:sha256,extracted_at:new Date().toISOString(),schema:"taxlounge_receipt_v1",advisory_only:true};
    // Do not persist a document before AI extraction succeeds and passes
    // financial validation: retries after provider errors remain possible.
    // Upload file to storage
    const filePath = `${actor.tenantId}/${clientId}/receipts/${crypto.randomUUID()}`;
    const { error: uploadErr } = await supabase.storage
      .from("client-documents")
      .upload(filePath, file, { contentType: file.type, upsert: false });
    if (uploadErr) throw new AccessError("Receipt storage was not confirmed; reconcile saved evidence before retrying.",503);

    // Create document record
    const { data: doc, error: docErr } = await supabase
      .from("documents")
      .insert({
        tenant_id: actor.tenantId,
        client_id: clientId,
        filename: file.name,
        mime_type: file.type,
        size_bytes: file.size,
        storage_path: filePath,
        document_type: "receipt",
        folder_path: "/receipts",
        uploaded_by_user_id: userData.user.id,
      })
      .select()
      .single();
    if (docErr || !doc) throw new AccessError("Receipt metadata save was not confirmed; reconcile the source before retrying.",503);

    const { data: fingerprint, error: fingerprintErr } = await supabase.from("document_fingerprints").insert({
      tenant_id: actor.tenantId,
      client_id: clientId,
      document_id: doc.id,
      sha256,
      size_bytes: file.size,
    }).select("id").single();
    if (fingerprintErr || !fingerprint) throw new AccessError("Receipt fingerprint save was not confirmed; retain the source and reconcile before retrying.",503);

    const confidence = extraction.confidence === "high" ? 95 : extraction.confidence === "medium" ? 75 : 45;
    const totalGrossPence = extraction.total_pence;
    const totalVatPence = extraction.vat_pence;
    const totalNetPence = extraction.subtotal_pence;
    const { data: savedExtraction, error: extractionErr } = await extractionWriter
      .from("receipt_extractions")
      .insert({
        tenant_id: actor.tenantId,
        client_id: clientId,
        document_id: doc.id,
        supplier_name: extraction.supplier_name || null,
        invoice_number: extraction.invoice_number || null,
        receipt_date: extraction.receipt_date || null,
        currency: extraction.currency,
        total_gross_pence: totalGrossPence,
        total_vat_pence: totalVatPence,
        total_net_pence: totalNetPence,
        confidence,
        raw_json: { ...extraction, provenance },
      })
      .select("id")
      .single();
    if (extractionErr || !savedExtraction) {
      // A network error is not proof that a write failed. Never delete the
      // source or fingerprint in an uncertain-save path.
      throw new AccessError("Receipt extraction save was not confirmed; reconcile saved evidence before retrying.",503);
    }
    const marked = await supabase.from("documents").update({
      status: "processed",
      ocr_text: JSON.stringify(extraction),
    }).eq("tenant_id",actor.tenantId).eq("client_id",clientId).eq("id",doc.id).select("id").single();
    if(marked.error||!marked.data)throw new AccessError("Extraction saved but document status could not be confirmed; open the review queue before retrying.",503);

    return new Response(JSON.stringify({
      document_id: doc.id,
      extraction_id: savedExtraction.id,
      extraction,
      provenance: {provider:provenance.provider,model:provenance.model,schema:provenance.schema,advisory_only:true},
      suggested_account: null,
    }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    // Do not log provider bodies, images, credentials or receipt contents.
    console.error("receipt-ocr failed", e instanceof AccessError ? e.status : 500);
    return new Response(JSON.stringify({ error: e instanceof AccessError ? e.message : "Receipt processing failed; check the evidence library before retrying." }), {
      status: e instanceof AccessError ? e.status : 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
