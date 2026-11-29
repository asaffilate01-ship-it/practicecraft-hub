import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { usePermissions } from "@/hooks/usePermissions";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { WorkspacePageHeader } from "@/components/layout/WorkspacePageHeader";
import { FinancialPdfReview } from "./FinancialPdfReview";
import { FileText, FolderOpen, Upload, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { evidenceCategories, validateEvidenceBatch, type EvidenceCategory } from "@/lib/clientEvidence";
import { staffEvidencePath, canReadLibraryPath, libraryCategory, libraryCategoryId, normaliseEvidenceTags, fileSha256, batchHasUncertainSave, type EvidenceOutcome } from "@/lib/evidenceLibrary";

const bytes=(n:number)=>!Number.isSafeInteger(n)||n<0?"—":n>=1048576?(n/1048576).toFixed(1)+" MB":(n/1024).toFixed(1)+" KB";
type Props={clientId:string|null;compact?:boolean};
export function EvidenceLibraryWorkspace({clientId,compact=false}:Props){
  const {user}=useAuth();
  const {tenantId,userKind,loading,can}=usePermissions();
  const allowed=!!user&&!!tenantId&&!loading&&userKind==="staff"&&can("documents","view");
  const mayUpload=allowed&&can("documents","upload");
  const mayReceipt=allowed&&can("ledger","view")&&can("ocr","view");
  const mayPdf=allowed&&can("accounts","view")&&can("accounts","prepare")&&can("ocr","view");
  const scopeKey=allowed?[tenantId,user?.id,clientId??"all"].join(":"):"";
  return !allowed?<p role="status">{loading?"Checking document permissions…":"Document workspace access unavailable."}</p>:<Library key={scopeKey} tenantId={tenantId!} userId={user!.id} clientId={clientId} compact={compact} mayUpload={mayUpload} mayReceipt={mayReceipt} mayPdf={mayPdf}/>;
}

function Library({tenantId,userId,clientId,compact,mayUpload,mayReceipt,mayPdf}:{tenantId:string;userId:string;clientId:string|null;compact:boolean;mayUpload:boolean;mayReceipt:boolean;mayPdf:boolean}){
  const qc=useQueryClient();
  const [search,setSearch]=useState("");
  const [filter,setFilter]=useState("all");
  const [status,setStatus]=useState("all");
  const [showUpload,setShowUpload]=useState(false);
  const [destination,setDestination]=useState(clientId??"");
  const [category,setCategory]=useState<EvidenceCategory>("other");
  const [tags,setTags]=useState("");
  const [files,setFiles]=useState<File[]>([]);
  const [outcomes,setOutcomes]=useState<EvidenceOutcome[]>([]);
  const [busy,setBusy]=useState(false);
  const [uncertain,setUncertain]=useState(false);
  const [opening,setOpening]=useState(false);
  const [pdfId,setPdfId]=useState<string|null>(null);
  const [download,setDownload]=useState<{id:string;url:string;updatedAt:string}|null>(null);
  const active=useRef(true), sending=useRef(false);
  const latest=useRef(mayUpload);latest.current=mayUpload;
  useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
  const clients=useQuery({queryKey:["evidence-library-clients",tenantId,userId,clientId],queryFn:async()=>{
    let q=supabase.from("clients").select("id,legal_name,status",{count:"exact"}).eq("tenant_id",tenantId);
    if(clientId)q=q.eq("id",clientId);
    else q=q.eq("status","active");
    const result=await q.order("legal_name").limit(500);
    if(result.error||result.count==null||result.data.length!==result.count)throw new Error("Complete client options unavailable.");
    return result.data;
  }});
  const authorisedClient=!clientId||(clients.isSuccess&&!clients.isError&&clients.data.some(c=>c.id===clientId));
  const documents=useQuery({queryKey:["documents-library",tenantId,userId,clientId,status],enabled:authorisedClient,queryFn:async()=>{
    let q=supabase.from("documents").select("id,tenant_id,client_id,filename,document_type,folder_path,mime_type,size_bytes,status,tags,created_at,updated_at,storage_path,request_id,clients(legal_name)",{count:"exact"}).eq("tenant_id",tenantId);
    if(clientId)q=q.eq("client_id",clientId);
    if(status!=="all")q=q.eq("status",status);
    const result=await q.order("created_at",{ascending:false}).limit(200);
    if(result.error||result.count==null)throw result.error??new Error("Document list unavailable.");
    return {rows:result.data,count:result.count};
  }});
  const ready=authorisedClient&&documents.isSuccess&&!documents.isError;
  const rows=ready?documents.data.rows:[];
  const pdfEligible=(row:typeof rows[number])=>mayPdf&&!!row.client_id&&row.mime_type==="application/pdf"&&row.size_bytes>0&&row.size_bytes<=5*1024*1024&&["pending","processed"].includes(row.status)&&["prior_accounts","trial_balance"].includes(libraryCategoryId(row)??"")&&canReadLibraryPath(row,{tenantId,clientId},clientId===null);
  const pdfSource=rows.find(row=>row.id===pdfId&&pdfEligible(row));
  const receiptIds=rows.filter(row=>row.client_id&&row.document_type==="receipt").map(row=>row.id);
  const extractions=useQuery({queryKey:["library-receipt-extractions",tenantId,userId,clientId,receiptIds.join(",")],enabled:mayReceipt&&ready&&receiptIds.length>0,queryFn:async()=>{
    const result=await supabase.from("receipt_extractions").select("document_id,client_id",{count:"exact"}).eq("tenant_id",tenantId).in("document_id",receiptIds).limit(1000);
    if(result.error||result.count==null||result.data.length!==result.count)throw new Error("Receipt extraction status unavailable.");
    return result.data;
  }});
  const options=clients.isSuccess&&!clients.isError?clients.data.filter(c=>c.status==="active"):[];
  const visible=rows.filter(row=>(filter==="all"||libraryCategoryId(row)===filter)&&[row.filename,row.clients?.legal_name??"",...(row.tags??[])].some(v=>v.toLowerCase().includes(search.trim().toLowerCase())));
  const refresh=async()=>{await Promise.all(["documents-library","client-documents","request-linked-evidence","accounts-wizard-evidence","library-receipt-extractions","portal-documents"].map(k=>qc.invalidateQueries({queryKey:[k]})));};
  const upload=async()=>{
    if(!mayUpload||!latest.current||!active.current||sending.current||uncertain||!files.length||clients.isError)return;
    let batch:ReturnType<typeof validateEvidenceBatch>,tagList:string[];
    const choice=libraryCategory(category);
    if(!choice)return;
    const dest=destination==="general"?null:destination;
    if(!destination||(clientId&&dest!==clientId)||(dest!==null&&!options.some(c=>c.id===dest))){toast.error("Choose an authorised upload destination.");return;}
    try{batch=validateEvidenceBatch(files);tagList=normaliseEvidenceTags(tags);}catch(e){toast.error(e instanceof Error?e.message:"Invalid upload.");return;}
    sending.current=true;setBusy(true);setOutcomes([]);
    const result:EvidenceOutcome[]=[];
    try{
      const identity=await supabase.auth.getUser();
      if(identity.error||identity.data.user?.id!==userId||!active.current||!latest.current)throw new Error("Session changed. Sign in again.");
      if(dest){
        const client=await supabase.from("clients").select("id").eq("tenant_id",tenantId).eq("id",dest).eq("status","active").single();
        if(client.error||!client.data)throw new Error("Client scope could not be verified.");
      }
      let stopped=false;
      for(let i=0;i<files.length;i++){
        const file=files[i];
        if(stopped||!active.current||!latest.current){result.push({name:file.name,status:"not attempted"});continue;}
        let id="";
        try{
          const sha256=await fileSha256(file);
          if(!active.current||!latest.current)throw new Error("Scope changed.");
          let check=supabase.from("document_fingerprints").select("document_id").eq("tenant_id",tenantId).eq("sha256",sha256);
          check=dest?check.eq("client_id",dest):check.is("client_id",null);
          const duplicate=await check.limit(1);
          if(duplicate.error)throw duplicate.error;
          if(duplicate.data.length){result.push({name:file.name,status:"duplicate",detail:"An exact fingerprint is already recorded. Check the existing document."});continue;}
          if(!active.current||!latest.current)throw new Error("Scope changed.");
          id=crypto.randomUUID();
          const storagePath=staffEvidencePath({tenantId,clientId:dest},category,id,file.name);
          const stored=await supabase.storage.from("client-documents").upload(storagePath,file,{contentType:batch[i].mime,upsert:false});
          if(stored.error||!active.current||!latest.current)throw new Error("Storage save not confirmed.");
          const saved=await supabase.from("documents").insert({id,tenant_id:tenantId,client_id:dest,uploaded_by_user_id:userId,filename:file.name,mime_type:batch[i].mime,size_bytes:file.size,storage_path:storagePath,document_type:choice.type,status:"pending",folder_path:"/staff/"+category,tags:tagList}).select("id").single();
          if(saved.error||!saved.data||!active.current||!latest.current)throw new Error("Document record not confirmed.");
          const fingerprint=await supabase.from("document_fingerprints").insert({tenant_id:tenantId,client_id:dest,document_id:id,sha256,size_bytes:file.size}).select("id").single();
          if(fingerprint.error||!fingerprint.data)throw new Error("Fingerprint save not confirmed.");
          result.push({name:file.name,status:"received"});
        }catch{
          stopped=true;
          result.push({name:file.name,status:"check",detail:"Save or duplicate check not confirmed. Do not resend until reconciled."+(id?" Document reference: "+id:"")});
        }
        if(active.current)setOutcomes([...result]);
      }
      if(active.current){setOutcomes(result);setUncertain(batchHasUncertainSave(result));setFiles([]);if(result.some(r=>r.status==="received"))toast.success("Confirmed files received as pending evidence; nothing was posted.");}
    }catch(e){if(active.current)toast.error(e instanceof Error?e.message:"Upload unavailable.");}
    finally{sending.current=false;if(active.current)setBusy(false);await refresh();}
  };
  const openFile=async(row:typeof rows[number])=>{
    if(!ready||opening||!canReadLibraryPath(row,{tenantId,clientId},clientId===null)){toast.error("Document scope or storage path unavailable.");return;}
    setOpening(true);setDownload(null);
    try{
      const identity=await supabase.auth.getUser();
      if(identity.error||identity.data.user?.id!==userId||!active.current)throw new Error("Session changed.");
      let q=supabase.from("documents").select("id,tenant_id,client_id,storage_path,updated_at").eq("tenant_id",tenantId).eq("id",row.id);
      q=row.client_id?q.eq("client_id",row.client_id):q.is("client_id",null);
      const fresh=await q.single();
      if(fresh.error||!fresh.data||fresh.data.updated_at!==row.updated_at||fresh.data.storage_path!==row.storage_path||!canReadLibraryPath(fresh.data,{tenantId,clientId},clientId===null))throw new Error("Document changed or unavailable. Refresh first.");
      const signed=await supabase.storage.from("client-documents").createSignedUrl(row.storage_path,60,{download:true});
      if(signed.error||!signed.data?.signedUrl)throw new Error("Secure download unavailable.");
      if(active.current)setDownload({id:row.id,url:signed.data.signedUrl,updatedAt:row.updated_at});
    }catch(e){if(active.current)toast.error(e instanceof Error?e.message:"Download unavailable.");}
    finally{if(active.current)setOpening(false);}
  };
  const actions=<><Button variant="outline" onClick={()=>void refresh()}><RefreshCw className="mr-2 h-4 w-4"/>Refresh</Button><Button disabled={!mayUpload||uncertain||clients.isError||!authorisedClient||(!!clientId&&!options.length)} onClick={()=>{setDestination(clientId??"");setShowUpload(true);}}><Upload className="mr-2 h-4 w-4"/>Upload evidence</Button></>;
  return <div className="space-y-4">
    {compact?<div className="flex flex-wrap justify-between items-center gap-2"><h2 className="font-semibold">Client evidence</h2><div className="flex flex-wrap gap-2">{actions}</div></div>:<WorkspacePageHeader eyebrow="Evidence library" title="Documents" icon={FolderOpen} description="Client records, accounting evidence and secure downloads. Uploaded files remain pending until reviewed." actions={actions}/>}
    {clients.isError&&<div role="alert">Client options unavailable. <Button variant="outline" onClick={()=>void clients.refetch()}>Retry</Button></div>}
    {!authorisedClient&&<p role="status">{clients.isPending?"Checking client scope…":"Selected client is not visible."}</p>}
    <div className="flex flex-wrap gap-2"><Button asChild variant="outline"><Link to={"/documents/requests"+(clientId?"?client="+encodeURIComponent(clientId):"")}>Document requests</Link></Button>{mayReceipt&&<Button asChild variant="outline"><Link to={"/receipt-reviews"+(clientId?"?client="+encodeURIComponent(clientId):"")}>Receipt review queue</Link></Button>}</div>
    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,12rem)_minmax(0,10rem)]">
      <Input aria-label="Search visible documents" placeholder="Search files, clients and tags" value={search} onChange={e=>setSearch(e.target.value)}/>
      <Select value={filter} onValueChange={setFilter}><SelectTrigger aria-label="Evidence category"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">All categories</SelectItem>{evidenceCategories.map(c=><SelectItem key={c.id} value={c.id}>{c.label}</SelectItem>)}</SelectContent></Select>
      <Select value={status} onValueChange={setStatus}><SelectTrigger aria-label="Recorded status"><SelectValue/></SelectTrigger><SelectContent>{["all","pending","processed","archived"].map(s=><SelectItem key={s} value={s}>{s==="all"?"All statuses":s}</SelectItem>)}</SelectContent></Select>
    </div>
    <Card className="workspace-panel"><CardHeader><CardTitle className="text-base">Evidence records</CardTitle><CardDescription>{ready?`Showing ${visible.length} matching records in the latest ${rows.length} of ${documents.data.count} visible documents. Category and text filters apply to this page.`:"Records not yet confirmed."}</CardDescription></CardHeader><CardContent className="space-y-2">
      {documents.isError?<div role="alert">Document list unavailable. <Button variant="outline" onClick={()=>void documents.refetch()}>Retry</Button></div>:!ready?<p role="status">Loading authorised documents…</p>:visible.length===0?<p className="text-sm text-muted-foreground">No matching documents visible.</p>:visible.map(row=>{
        const label=libraryCategory(libraryCategoryId(row))?.label??row.document_type.replace(/_/g," ");
        const extracted=mayReceipt&&extractions.isSuccess&&!extractions.isError&&extractions.data.some(e=>e.document_id===row.id&&e.client_id===row.client_id);
        return <div key={row.id} className="flex flex-wrap items-start justify-between gap-3 rounded-lg border p-3"><div className="min-w-0 flex-1"><div className="flex items-start gap-2"><FileText className="mt-1 h-4 w-4 shrink-0 text-primary"/><p className="text-sm font-medium break-all">{row.filename}</p></div><p className="text-xs text-muted-foreground">{row.client_id?(row.clients?.legal_name??"Client name unavailable"):"General practice evidence"} · {bytes(row.size_bytes)} · {row.created_at.slice(0,10)}</p><div className="mt-2 flex flex-wrap gap-1"><Badge variant="outline">{label}</Badge><Badge variant="secondary">{row.status}</Badge>{row.request_id&&<Badge variant="outline">Request linked</Badge>}{row.tags?.map(tag=><Badge variant="outline" key={tag}>{tag}</Badge>)}</div>{mayReceipt&&row.document_type==="receipt"&&<p className="mt-1 text-xs text-muted-foreground">{extractions.isError?"Extraction status unavailable":extracted?"Recorded receipt extraction available":extractions.isSuccess?"No extraction visible — retain source for review":"Checking extraction status…"}</p>}</div><div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" disabled={opening} onClick={()=>void openFile(row)}>Prepare download</Button>{pdfEligible(row)&&<Button variant="outline" size="sm" onClick={()=>setPdfId(row.id)}>Review financial PDF</Button>}{extracted&&<Button asChild variant="outline" size="sm"><Link to={"/receipt-reviews?"+new URLSearchParams({client:row.client_id!,document:row.id})}>Review extraction</Link></Button>}{download?.id===row.id&&download.updatedAt===row.updated_at&&<a href={download.url} target="_blank" rel="noopener noreferrer" className="self-center text-sm underline" onClick={()=>setDownload(null)}>Download (60-second link)</a>}</div></div>;
      })}
    </CardContent></Card>
    {pdfSource&&<FinancialPdfReview key={pdfSource.id+":"+pdfSource.updated_at} source={pdfSource} onClose={()=>setPdfId(null)}/>}
    <Dialog open={showUpload&&mayUpload} onOpenChange={value=>{if(!busy)setShowUpload(value);}}><DialogContent className="sm:max-w-lg max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>Receive accounting evidence</DialogTitle></DialogHeader><div className="space-y-3">
      <div className="space-y-1"><label className="text-sm font-medium">Destination</label><Select value={destination} disabled={!!clientId||busy||uncertain} onValueChange={setDestination}><SelectTrigger><SelectValue placeholder="Choose a client or general practice folder"/></SelectTrigger><SelectContent>{!clientId&&<SelectItem value="general">General practice evidence (no client)</SelectItem>}{options.map(c=><SelectItem key={c.id} value={c.id}>{c.legal_name}</SelectItem>)}</SelectContent></Select></div>
      <div className="space-y-1"><label className="text-sm font-medium">Evidence category</label><Select value={category} disabled={busy||uncertain} onValueChange={v=>setCategory(v as EvidenceCategory)}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent>{evidenceCategories.map(c=><SelectItem key={c.id} value={c.id}>{c.label}</SelectItem>)}</SelectContent></Select></div>
      <label className="space-y-1 text-sm font-medium">Tags (optional)<Input value={tags} disabled={busy||uncertain} onChange={e=>setTags(e.target.value)} placeholder="Year end, Q4"/></label>
      <label className="space-y-1 text-sm font-medium">Files (up to 10, 20 MB each)<Input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.csv,.xls,.xlsx,.doc,.docx" disabled={busy||uncertain} onChange={e=>{try{const next=Array.from(e.target.files??[]);validateEvidenceBatch(next);setFiles(next);setOutcomes([]);}catch(error){setFiles([]);toast.error(error instanceof Error?error.message:"Invalid files.");}e.target.value="";}}/></label>
      {files.map((f,i)=><p key={i} className="text-xs break-all">{f.name} · {bytes(f.size)}</p>)}
      {outcomes.map((o,i)=><div className="rounded border p-2 text-sm" key={i}><p className="break-all">{o.name}</p><Badge variant={o.status==="check"?"destructive":"secondary"}>{o.status}</Badge>{o.detail&&<p className="text-xs break-all">{o.detail}</p>}</div>)}
      <p className="text-xs text-muted-foreground">Known exact fingerprints are skipped. Files without historical fingerprints may still duplicate earlier evidence. No automatic OCR, posting or deletion occurs.</p>
      {uncertain&&<p role="alert" className="text-sm text-destructive">Reconcile the uncertain result with the practice before reopening and retrying. The source file was not automatically deleted.</p>}
    </div><DialogFooter><Button variant="outline" disabled={busy} onClick={()=>setShowUpload(false)}>Close</Button><Button disabled={!mayUpload||busy||uncertain||!destination||!files.length} onClick={()=>void upload()}>{busy?"Receiving…":"Receive files"}</Button></DialogFooter></DialogContent></Dialog>
    {uncertain&&!showUpload&&<p role="alert" className="text-sm text-destructive">An upload requires reconciliation. Check existing records before reopening the workspace.</p>}
  </div>;
}
