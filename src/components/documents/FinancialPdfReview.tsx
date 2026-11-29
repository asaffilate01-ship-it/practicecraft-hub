import {useEffect,useRef,useState} from "react";
import {supabase} from "@/integrations/supabase/client";
import {useAuth} from "@/contexts/AuthContext";
import {usePermissions} from "@/hooks/usePermissions";
import {Button} from "@/components/ui/button";
import {Checkbox} from "@/components/ui/checkbox";
import {Badge} from "@/components/ui/badge";
import {Textarea} from "@/components/ui/textarea";
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from "@/components/ui/select";
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from "@/components/ui/dialog";
import {safeClientDocumentPath} from "@/lib/documentRequestFlow";
import {validatePdfPreview,buildPdfEvidenceCsv,type PdfReviewResult,type RowDecision} from "@/lib/financialPdfReview";

type Source={id:string;tenant_id:string;client_id:string|null;filename:string;storage_path:string;updated_at:string};
export function FinancialPdfReview({source,onClose}:{source:Source;onClose:()=>void}){
  const {user}=useAuth();
  const {tenantId,userKind,loading,can}=usePermissions();
  const allowed=!!user&&!!tenantId&&tenantId===source.tenant_id&&!!source.client_id&&!loading&&userKind==="staff"&&can("documents","view")&&can("accounts","view")&&can("accounts","prepare")&&can("ocr","view")&&safeClientDocumentPath(source.storage_path,tenantId,source.client_id);
  const scope=allowed?[tenantId,user?.id,source.id,source.client_id,source.updated_at,source.storage_path].join(":"):"";
  const active=useRef(scope);active.current=scope;
  const sequence=useRef(0);
  useEffect(()=>{active.current=scope;return()=>{active.current="";sequence.current++;};},[scope]);
  const [approved,setApproved]=useState(false);
  const [busy,setBusy]=useState(false);
  const [result,setResult]=useState<PdfReviewResult|null>(null);
  const [decisions,setDecisions]=useState<(RowDecision|undefined)[]>([]);
  const [note,setNote]=useState("");
  const [error,setError]=useState("");
  const [link,setLink]=useState("");
  const [opening,setOpening]=useState(false);
  const [exporting,setExporting]=useState(false);
  const expected={documentId:source.id,clientId:source.client_id??"",updatedAt:source.updated_at};
  useEffect(()=>{setApproved(false);setResult(null);setDecisions([]);setNote("");setError("");setLink("");setBusy(false);setOpening(false);setExporting(false);},[scope]);
  const stillCurrent=()=>!!scope&&active.current===scope;
  const refreshSource=async()=>{
    const auth=await supabase.auth.getUser();
    if(!stillCurrent()||auth.error||auth.data.user?.id!==user?.id)throw new Error("Source session changed. Close and reopen this workpaper.");
    const fresh=await supabase.from("documents").select("id,storage_path,updated_at").eq("tenant_id",source.tenant_id).eq("client_id",expected.clientId).eq("id",expected.documentId).single();
    if(fresh.error||!fresh.data||fresh.data.updated_at!==expected.updatedAt||fresh.data.storage_path!==source.storage_path||!stillCurrent())throw new Error("Source document changed or is no longer available.");
  };
  const extract=async()=>{
    if(!allowed||!approved||busy||!stillCurrent())return;
    const attempt=++sequence.current;
    setBusy(true);setResult(null);setDecisions([]);setNote("");setError("");setApproved(false);
    try{
      await refreshSource();
      const {data:{session}}=await supabase.auth.getSession();
      if(!session||session.user.id!==user?.id||!stillCurrent())throw new Error("Session changed.");
      const response=await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ocr/financial-pdf/preview`,{
        method:"POST",headers:{Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},
        body:JSON.stringify({...expected,providerConsent:"openai_financial_pdf_v1"}),signal:AbortSignal.timeout(90000),cache:"no-store",
      });
      if(!response.ok){throw new Error(response.status===503?"The approved financial PDF provider is unavailable or not configured. Review the source manually.":response.status===429?"Provider rate or usage limit reached. No automatic retry.":response.status===409?"The original document changed or could not be verified.": "Financial PDF preview unavailable. Review the source manually.");}
      const preview=validatePdfPreview(await response.json(),expected);
      if(stillCurrent()&&sequence.current===attempt){setResult(preview);setDecisions(Array(preview.extraction.rows.length).fill(undefined));}
    }catch(e){if(stillCurrent()&&sequence.current===attempt)setError(e instanceof Error?e.message:"Preview unavailable.");}
    finally{if(stillCurrent()&&sequence.current===attempt)setBusy(false);}
  };
  const original=async()=>{
    if(!allowed||opening)return;
    setOpening(true);setError("");setLink("");
    try{
      await refreshSource();
      const signed=await supabase.storage.from("client-documents").createSignedUrl(source.storage_path,60,{download:true});
      if(signed.error||!signed.data?.signedUrl)throw new Error("Source download unavailable.");
      if(stillCurrent())setLink(signed.data.signedUrl);
    }catch(e){if(stillCurrent())setError(e instanceof Error?e.message:"Source unavailable.");}
    finally{if(stillCurrent())setOpening(false);}
  };
  let csv:string|undefined;
  if(result)try{csv=buildPdfEvidenceCsv(result,expected,decisions,note);}catch{/* Wait for all decisions and a note. */}
  const save=async()=>{
    if(!csv||!allowed||exporting)return;
    setExporting(true);setError("");
    try{
      await refreshSource();
      if(!stillCurrent())return;
      const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
      const anchor=document.createElement("a");anchor.href=url;anchor.download="taxlounge-financial-evidence-"+source.id.slice(0,8)+".csv";anchor.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(e){if(stillCurrent())setError(e instanceof Error?e.message:"Export unavailable.");}
    finally{if(stillCurrent())setExporting(false);}
  };
  return <Dialog open onOpenChange={open=>{if(!open)onClose();}}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-4xl">
    <DialogHeader><DialogTitle>Financial PDF evidence review</DialogTitle><DialogDescription className="break-all">{source.filename}</DialogDescription></DialogHeader>
    {!allowed?<p role="alert">Financial PDF review access unavailable.</p>:<div className="space-y-4">
      <p className="text-sm text-muted-foreground">Preview up to 40 financial cells from the selected accounts or trial-balance PDF. The model transcribes printed figures and page references; it does not calculate balances, map accounts, approve evidence or post entries. Page references, units and completeness are not independently verified.</p>
      <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={opening} onClick={()=>void original()}>Prepare original PDF</Button>{link&&<a href={link} className="self-center text-sm underline" rel="noopener noreferrer" target="_blank" onClick={()=>setLink("")}>Download original (60-second link)</a>}</div>
      <label className="flex gap-2 items-start text-sm"><Checkbox checked={approved} disabled={busy} onCheckedChange={v=>setApproved(v===true)}/>I confirm this practice is authorised to send this specific PDF to its separately configured OpenAI financial-document provider. The file contains only the intended financial evidence; I have checked its size and pages. Processing may incur API costs.</label>
      <Button disabled={!approved||busy||exporting} onClick={()=>void extract()}>{busy?"Extracting preview…":"Generate financial evidence preview"}</Button>
      {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
      {result&&<div className="space-y-3">
        <div className="rounded-lg border p-3 text-sm space-y-1"><Badge variant="outline">Draft transcription only</Badge><p>Reported document kind: {result.extraction.kind.replace(/_/g," ")}</p><p>Printed period: {result.extraction.period_label??"Unclear"} · Currency: {result.extraction.currency_label??"Unclear"} · Units: {result.extraction.unit_label??"Unclear"}</p><p className="text-xs text-muted-foreground">Provider: {result.provenance.provider} · {result.provenance.model}. {result.extraction.partial?"Model reported omitted or uncertain cells.":"Coverage has not been independently verified."}</p><p className="break-all text-xs text-muted-foreground">Source SHA-256: {result.source.sha256}</p></div>
        {!result.extraction.rows.length?<p role="status" className="text-sm">No supported financial cells returned. Review the PDF manually.</p>:<>
          <p className="text-sm">Compare each cell against its original page and column, including units, signs and the accounting period. Exclude anything inaccurate, uncertain or irrelevant. Retain the reviewed schedule with the client evidence.</p>
          <div className="max-h-80 overflow-auto rounded-lg border"><table className="min-w-[38rem] w-full text-sm"><thead className="sticky top-0 bg-muted text-left"><tr>{["Page","Section / label","Column","Printed amount","Human review"].map(label=><th key={label} className="p-2">{label}</th>)}</tr></thead><tbody>{result.extraction.rows.map((row,i)=><tr key={i} className="border-t align-top"><td className="p-2">{row.page}</td><td className="p-2"><p className="text-xs text-muted-foreground">{row.section}</p><p className="break-words">{row.label}</p></td><td className="p-2">{row.column}</td><td className="p-2 font-mono">{row.printed_amount}</td><td className="p-2"><Select value={decisions[i]??""} disabled={exporting} onValueChange={value=>setDecisions(current=>current.map((item,index)=>index===i?value as RowDecision:item))}><SelectTrigger aria-label={"Review extracted cell "+(i+1)} className="min-w-[9rem]"><SelectValue placeholder="Review cell"/></SelectTrigger><SelectContent><SelectItem value="matches">Matches original</SelectItem><SelectItem value="exclude">Exclude / unclear</SelectItem></SelectContent></Select></td></tr>)}</tbody></table></div>
          <label className="space-y-1 text-sm">Evidence review note (12–1,000 characters)<Textarea disabled={exporting} value={note} maxLength={1000} onChange={e=>setNote(e.target.value)} placeholder="Confirm the source, period, units and any excluded values or unresolved questions."/></label>
          <Button variant="outline" disabled={!csv||exporting} onClick={()=>void save()}>{exporting?"Verifying source…":"Export reviewed evidence CSV"}</Button>
          <p className="text-xs text-muted-foreground">This is an evidence schedule, not a trial balance import or audit approval. Export requires a decision for every cell and at least one retained cell. Nothing is saved to the ledger or submitted. Upload the reviewed workpaper separately if required.</p>
        </>}
      </div>}
    </div>}
    <div className="flex justify-end"><Button variant="outline" onClick={onClose}>Close workpaper</Button></div>
  </DialogContent></Dialog>;
}
