import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useWorkspaceNavigation } from "@/hooks/useWorkspaceNavigation";
import { useClientContext } from "@/contexts/ClientContext";
import { inspectReceiptProvenance, sameReceiptCandidate } from "@/lib/receiptProvenance";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";

export function ReceiptProvenancePanel({documentId,clientId}:{documentId:string;clientId:string}){
  const nav=useWorkspaceNavigation();
  const {selectedClientId}=useClientContext();
  const {tenantId,user}=nav;
  const allowed=!!tenantId&&!!user&&!!documentId&&!!clientId&&!nav.loading&&(!selectedClientId||selectedClientId===clientId)&&nav.hasWorkspace("/receipt-reviews")&&nav.access.can("documents","view");
  const [expanded,setExpanded]=useState(false);
  const query=useQuery({
    queryKey:["receipt-provenance",tenantId,user?.id,nav.access.role,clientId,documentId,allowed],
    enabled:allowed&&expanded,
    queryFn:async()=>{
      const document=await supabase.from("documents").select("id").eq("tenant_id",tenantId!).eq("client_id",clientId).eq("id",documentId).eq("document_type","receipt").single();
      if(document.error||!document.data)throw new Error("Source unavailable");
      const extraction=await supabase.from("receipt_extractions").select("document_id,client_id,supplier_name,invoice_number,receipt_date,currency,total_gross_pence,confidence,raw_json").eq("tenant_id",tenantId!).eq("client_id",clientId).eq("document_id",documentId).single();
      if(extraction.error||!extraction.data)throw new Error("Extraction unavailable");
      const fingerprint=await supabase.from("document_fingerprints").select("sha256").eq("tenant_id",tenantId!).eq("client_id",clientId).eq("document_id",documentId).maybeSingle();
      if(fingerprint.error)throw new Error("Fingerprint lookup unavailable");
      const source=extraction.data;
      const provenance=inspectReceiptProvenance(source.raw_json && typeof source.raw_json === "object" && !Array.isArray(source.raw_json) ? source.raw_json.provenance : null,fingerprint.data?.sha256);
      if(source.currency!=="GBP"||!source.receipt_date||!Number.isSafeInteger(source.total_gross_pence)||!source.total_gross_pence||source.total_gross_pence<0)return {provenance,confidence:source.confidence,candidates:[],coverage:null};
      const result=await supabase.from("receipt_extractions").select("document_id,client_id,supplier_name,invoice_number,receipt_date,currency,total_gross_pence",{count:"exact"}).eq("tenant_id",tenantId!).eq("client_id",clientId).neq("document_id",documentId).eq("currency","GBP").eq("receipt_date",source.receipt_date).eq("total_gross_pence",source.total_gross_pence).order("document_id").limit(100);
      if(result.error||!result.data||result.count==null)throw new Error("Duplicate candidate lookup unavailable");
      const candidates=result.data.flatMap(row=>{const reason=sameReceiptCandidate(source,row);return reason?[{row,reason}]:[];});
      return {provenance,confidence:source.confidence,candidates,coverage:{loaded:result.data.length,total:result.count}};
    }
  });
  if(!allowed)return null;
  return <section aria-label="Extraction provenance and duplicate evidence" className="space-y-3 rounded-xl border bg-card p-4">
    <h3 className="font-semibold">Extraction provenance and duplicate evidence</h3>
    <p className="text-sm text-muted-foreground">Inspect recorded source metadata and potential duplicate receipts before accounting review. This does not verify the current file bytes or prove duplication.</p>
    <Button variant="outline" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>{expanded?"Hide evidence checks":"Inspect evidence checks"}</Button>
    {expanded&&(query.isPending?<p role="status">Checking evidence records…</p>:query.isError?<div role="alert" className="text-sm"><p>Evidence checks unavailable. Do not assume the receipt is unique.</p><Button variant="outline" onClick={()=>void query.refetch()}>Retry</Button></div>:query.data&&<>
      <dl className="grid gap-2 sm:grid-cols-2 text-sm">
        <div><dt className="text-muted-foreground">Recorded provider</dt><dd>{query.data.provenance.status==="unavailable"?"Unavailable / legacy":query.data.provenance.provider}</dd></div>
        <div><dt className="text-muted-foreground">Model</dt><dd className="break-all">{query.data.provenance.status==="unavailable"?"—":query.data.provenance.model}</dd></div>
        <div><dt className="text-muted-foreground">Extraction timestamp</dt><dd>{query.data.provenance.status==="unavailable"?"—":query.data.provenance.extractedAt}</dd></div>
        <div><dt className="text-muted-foreground">Recorded confidence indicator</dt><dd>{query.data.confidence===95?"High":query.data.confidence===75?"Medium":query.data.confidence===45?"Low":"Unknown"} (not calibrated accuracy)</dd></div>
      </dl>
      <p role="status" className="text-sm">{query.data.provenance.status==="recorded_match"?"Recorded extraction hash agrees with stored document fingerprint.":query.data.provenance.status==="recorded_mismatch"?"Recorded extraction hash differs from the document fingerprint. Investigate the original source.":query.data.provenance.status==="fingerprint_unavailable"?"Stored fingerprint unavailable.":"Recorded extraction provenance unavailable."}</p>
      {query.data.coverage?<p className="text-sm text-muted-foreground">Checked {query.data.coverage.loaded} of {query.data.coverage.total} other receipts with the same date and GBP amount. {query.data.coverage.loaded<query.data.coverage.total?"Search is incomplete. ":""}{query.data.candidates.length} same-supplier candidates in the loaded results.</p>:<p className="text-sm">Duplicate check unavailable for this receipt.</p>}
      {query.data.candidates.map(({row,reason})=><article key={row.document_id} className="rounded-lg border p-3 text-sm"><p className="font-medium">{row.supplier_name}</p><p>{reason==="supplier_invoice_date_amount"?"Same supplier, invoice number, date and gross amount":"Same supplier, date and gross amount"}</p><Button asChild variant="link" className="h-auto p-0"><Link to={"/receipt-reviews?"+new URLSearchParams({client:clientId,document:row.document_id}).toString()}>Inspect candidate receipt</Link></Button></article>)}
      <p className="text-xs text-muted-foreground">Compare original evidence. These checks do not approve, reject, delete, post or allocate any records.</p>
      <Button variant="outline" disabled={query.isFetching} onClick={()=>void query.refetch()}>Refresh evidence checks</Button>
    </>)}
  </section>;
}
