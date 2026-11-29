import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { usePermissions } from "@/hooks/usePermissions";
import { useClientContext } from "@/contexts/ClientContext";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { FileQuestion, Plus, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { WorkspacePageHeader } from "@/components/layout/WorkspacePageHeader";
import { evidenceCategories } from "@/lib/clientEvidence";
import { OPEN_REQUEST_STATUSES, requestCategoryLabel, linkedEvidenceCategory, isOpenRequest, validateNewRequest, evidenceCoverage, evidenceFingerprint, safeClientDocumentPath, type LinkedEvidence } from "@/lib/documentRequestFlow";
import type { Tables } from "@/integrations/supabase/types";

type RequestRow = Pick<Tables<"document_requests">,"id"|"tenant_id"|"client_id"|"title"|"description"|"document_types"|"status"|"due_date"|"updated_at"|"completed_at">;
const requestColumns = "id,tenant_id,client_id,title,description,document_types,status,due_date,updated_at,completed_at" as const;
const statusLabel=(value:string)=>value==="sent"?"Legacy sent":value.replace(/_/g," ");
async function linkedDocuments(request:RequestRow):Promise<LinkedEvidence[]> {
  const result=await supabase.from("documents")
    .select("id,tenant_id,client_id,request_id,filename,document_type,folder_path,status,updated_at,storage_path",{count:"exact"})
    .eq("tenant_id",request.tenant_id).eq("client_id",request.client_id).eq("request_id",request.id).order("created_at",{ascending:false}).limit(500);
  if(result.error||result.count==null||result.data.length!==result.count)throw new Error("Complete linked evidence unavailable.");
  return result.data;
}
function RequestReview({request,userId,mayManage,onChanged}:{request:RequestRow;userId:string;mayManage:boolean;onChanged:()=>Promise<void>}){
  const key=["request-linked-evidence",request.tenant_id,userId,request.client_id,request.id];
  const query=useQuery({queryKey:key,queryFn:()=>linkedDocuments(request)});
  const docs=query.isSuccess&&!query.isError?query.data:undefined;
  const coverage=docs?evidenceCoverage(request,docs):undefined;
  const fingerprint=docs?evidenceFingerprint(request,docs):"";
  const [confirmedFingerprint,setConfirmedFingerprint]=useState("");
  const [link,setLink]=useState<{id:string;url:string;fingerprint:string}|null>(null);
  const [opening,setOpening]=useState(false);
  const [uncertain,setUncertain]=useState(false);
  const active=useRef(true);
  useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
  const confirm=confirmedFingerprint!==""&&confirmedFingerprint===fingerprint;
  const fulfil=useMutation({mutationFn:async()=>{
    if(!mayManage||uncertain||!coverage?.canFulfil||!confirm)throw new Error("Review the complete linked evidence before fulfilling the request.");
    const identity=await supabase.auth.getUser();
    if(identity.error||identity.data.user?.id!==userId||!active.current)throw new Error("Session or request context changed.");
    const fresh=await supabase.from("document_requests").select(requestColumns).eq("tenant_id",request.tenant_id).eq("client_id",request.client_id).eq("id",request.id).single();
    if(fresh.error||!fresh.data||fresh.data.updated_at!==request.updated_at)throw new Error("The request changed. Refresh and review the current records.");
    const latest=await linkedDocuments(fresh.data);
    if(!active.current||!evidenceCoverage(fresh.data,latest).canFulfil||evidenceFingerprint(fresh.data,latest)!==confirmedFingerprint)throw new Error("Linked evidence changed. Refresh and review it again.");
    const result=await supabase.from("document_requests").update({status:"fulfilled",completed_at:new Date().toISOString()})
      .eq("tenant_id",request.tenant_id).eq("client_id",request.client_id).eq("id",request.id).eq("updated_at",request.updated_at).in("status",OPEN_REQUEST_STATUSES).select("id").single();
    if(result.error||!result.data){setUncertain(true);throw new Error("Completion could not be confirmed. Refresh and reconcile the recorded status before retrying.");}
  },onSuccess:async()=>{setConfirmedFingerprint("");await onChanged();toast.success("Request marked fulfilled following staff evidence confirmation.");},onError:(error:Error)=>{setConfirmedFingerprint("");void query.refetch();toast.error(error.message);}});
  const open=async(doc:LinkedEvidence)=>{
    if(!docs?.some(row=>row.id===doc.id)||!safeClientDocumentPath(doc.storage_path,request.tenant_id,request.client_id)||opening){toast.error("Document path or scope is unavailable.");return;}
    setOpening(true);setLink(null);
    try{
      const identity=await supabase.auth.getUser();
      if(identity.error||identity.data.user?.id!==userId||!active.current)throw new Error("Sign in again.");
      const fresh=await supabase.from("documents").select("storage_path,updated_at").eq("tenant_id",request.tenant_id).eq("client_id",request.client_id).eq("request_id",request.id).eq("id",doc.id).single();
      if(fresh.error||!fresh.data||fresh.data.updated_at!==doc.updated_at||fresh.data.storage_path!==doc.storage_path)throw new Error("The document changed. Refresh first.");
      const result=await supabase.storage.from("client-documents").createSignedUrl(doc.storage_path,60,{download:true});
      if(result.error||!result.data?.signedUrl)throw new Error("Document unavailable.");
      if(active.current)setLink({id:doc.id,url:result.data.signedUrl,fingerprint});
    }catch(error){toast.error(error instanceof Error?error.message:"Download unavailable.");}
    finally{if(active.current)setOpening(false);}
  };
  return <Card className="workspace-panel"><CardHeader><CardTitle className="text-base">Review linked evidence</CardTitle><CardDescription>{request.title} · {statusLabel(request.status)}</CardDescription></CardHeader><CardContent className="space-y-4">
    {request.description&&<p className="text-sm whitespace-pre-wrap break-words">{request.description}</p>}
    {query.isError?<div role="alert">Evidence unavailable. <Button variant="outline" onClick={()=>void query.refetch()}>Retry</Button></div>:!docs||!coverage?<p role="status">Loading linked documents…</p>:<>
      <p className="text-sm">{coverage.linked.length} linked document(s). {coverage.eligible.length} visible pending or processed record(s).</p>
      {coverage.missing.length>0&&<p role="alert" className="text-sm text-destructive">Missing or unmapped categories: {coverage.missing.map(requestCategoryLabel).join(", ")}.</p>}
      {coverage.linked.length===0&&<p className="text-sm text-muted-foreground">No evidence has been linked to this request.</p>}
      {coverage.linked.map(doc=><div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border p-3" key={doc.id}><div className="min-w-0 flex-1"><p className="text-sm font-medium break-all">{doc.filename}</p><p className="text-xs text-muted-foreground">{linkedEvidenceCategory(doc)?requestCategoryLabel(linkedEvidenceCategory(doc)!):"Unmapped category"} · {doc.status}</p></div><Button variant="outline" size="sm" disabled={opening} onClick={()=>void open(doc)}>Prepare download</Button>{link?.id===doc.id&&link.fingerprint===fingerprint&&<a className="text-sm underline break-words" href={link.url} target="_blank" rel="noopener noreferrer" onClick={()=>setLink(null)}>Download file (60-second link)</a>}</div>)}
      <p className="text-xs text-muted-foreground">Category coverage does not verify the contents, period, legibility, or accounting accuracy. Review every original document, including any specific legacy requirements.</p>
      {mayManage&&isOpenRequest(request.status)&&<><label className="flex items-start gap-2 text-sm"><Checkbox checked={confirm} disabled={!coverage.canFulfil||fulfil.isPending||uncertain} onCheckedChange={v=>setConfirmedFingerprint(v===true?fingerprint:"")}/>I have reviewed the linked documents and confirm that all requested evidence, dates and content are complete.</label><Button disabled={!confirm||!coverage.canFulfil||fulfil.isPending||uncertain} onClick={()=>fulfil.mutate()}>Mark request fulfilled</Button></>}
      {uncertain&&<p role="alert" className="text-sm text-destructive">Completion was not confirmed. Reconcile the recorded status before reopening this review.</p>}
    </>}
  </CardContent></Card>;
}

export default function DocumentRequests(){
  const {user}=useAuth();
  const {tenantId,userKind,loading,can}=usePermissions();
  const {selectedClientId}=useClientContext();
  const [params,setParams]=useSearchParams();
  const requestedId=params.get("request");
  const validRequestedId=!!requestedId&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestedId);
  const clientScope=selectedClientId||params.get("client")||null;
  const allowed=!!tenantId&&!!user&&!loading&&userKind==="staff"&&can("documents","view");
  const mayManage=allowed&&can("documents","upload");
  const qc=useQueryClient();
  const [search,setSearch]=useState("");
  const [filter,setFilter]=useState("open");
  const [selectedId,setSelectedId]=useState<string|null>(null);
  const [createOpen,setCreateOpen]=useState(false);
  const [clientId,setClientId]=useState("");
  const [title,setTitle]=useState("");
  const [description,setDescription]=useState("");
  const [categories,setCategories]=useState<string[]>([]);
  const [dueDate,setDueDate]=useState("");
  const [uncertain,setUncertain]=useState(false);
  const scopeKey=allowed?[tenantId,user?.id,clientScope].join(":"):"";
  const currentScope=useRef(scopeKey);currentScope.current=scopeKey;
  useEffect(()=>{setSelectedId(null);setCreateOpen(false);setClientId("");setTitle("");setDescription("");setCategories([]);setDueDate("");setUncertain(false);},[scopeKey]);
  useEffect(()=>()=>{currentScope.current="";},[]);
  const clients=useQuery({queryKey:["request-client-options",tenantId,user?.id,clientScope,allowed],enabled:allowed,queryFn:async()=>{
    let q=supabase.from("clients").select("id,legal_name",{count:"exact"}).eq("tenant_id",tenantId!).eq("status","active");
    if(clientScope)q=q.eq("id",clientScope);
    const result=await q.order("legal_name").limit(500);
    if(result.error||result.count==null||result.data.length!==result.count)throw new Error("Complete client options unavailable.");
    return result.data;
  }});
  const requests=useQuery({queryKey:["document-requests",tenantId,user?.id,clientScope,filter,allowed],enabled:allowed,queryFn:async()=>{
    let q=supabase.from("document_requests").select("id,tenant_id,client_id,title,description,document_types,status,due_date,updated_at,completed_at,clients(legal_name)",{count:"exact"}).eq("tenant_id",tenantId!);
    if(clientScope)q=q.eq("client_id",clientScope);
    if(filter==="open")q=q.in("status",OPEN_REQUEST_STATUSES);else if(filter!=="all")q=q.eq("status",filter);
    const result=await q.order("created_at",{ascending:false}).limit(200);
    if(result.error||result.count==null)throw result.error??new Error("Request list unavailable.");
    return {rows:result.data,count:result.count};
  }});
  const requested=useQuery({queryKey:["document-requests","direct",tenantId,user?.id,clientScope,requestedId,allowed],enabled:allowed&&validRequestedId,queryFn:async()=>{
    let q=supabase.from("document_requests").select("id,tenant_id,client_id,title,description,document_types,status,due_date,updated_at,completed_at,clients(legal_name)").eq("tenant_id",tenantId!).eq("id",requestedId!);
    if(clientScope)q=q.eq("client_id",clientScope);
    const result=await q.maybeSingle();
    if(result.error)throw result.error;
    return result.data;
  }});
  const ready=requests.isSuccess&&!requests.isError;
  const rows=ready?requests.data.rows:[];
  const options=clients.isSuccess&&!clients.isError?clients.data:[];
  const selected=selectedId?rows.find(row=>row.id===selectedId):requested.isSuccess&&!requested.isError&&requestedId?requested.data:null;
  const clearRequested=()=>{const next=new URLSearchParams(params);next.delete("request");setParams(next);setSelectedId(null);};
  const visible=rows.filter(row=>(row.title+" "+(row.clients?.legal_name??"")).toLowerCase().includes(search.trim().toLowerCase()));
  const refresh=async()=>{await Promise.all([qc.invalidateQueries({queryKey:["document-requests"]}),qc.invalidateQueries({queryKey:["portal-home-totals"]}),qc.invalidateQueries({queryKey:["home-portal-doc-requests"]}),qc.invalidateQueries({queryKey:["portal-evidence-requests"]})]);};
  const create=useMutation({mutationFn:async()=>{
    if(!mayManage||!tenantId||!user||uncertain||!options.some(c=>c.id===clientId)||(clientScope&&clientScope!==clientId))throw new Error("Choose an authorised active client.");
    const payload=validateNewRequest({title,description,dueDate,categories});
    const identity=await supabase.auth.getUser();
    if(identity.error||identity.data.user?.id!==user.id||currentScope.current!==scopeKey)throw new Error("Session or client context changed.");
    const fresh=await supabase.from("clients").select("id").eq("tenant_id",tenantId).eq("id",clientId).eq("status","active").single();
    if(fresh.error||!fresh.data||currentScope.current!==scopeKey)throw new Error("Client scope unavailable.");
    const result=await supabase.from("document_requests").insert({...payload,tenant_id:tenantId,client_id:clientId,requested_by_user_id:user.id}).select("id").single();
    if(result.error||!result.data){setUncertain(true);throw new Error("Request creation could not be confirmed. Check existing requests before retrying.");}
  },onSuccess:async()=>{await refresh();setCreateOpen(false);setTitle("");setDescription("");setCategories([]);setDueDate("");toast.success("Portal document request created. No email or message delivery has been confirmed.");},onError:(error:Error)=>{void refresh();toast.error(error.message);}});
  if(!allowed)return <p role="status">{loading?"Checking document access…":"Document requests are unavailable."}</p>;
  return <div className="space-y-5">
    <WorkspacePageHeader eyebrow="Client evidence" title="Document requests" icon={FileQuestion} description="Request accounting evidence, monitor outstanding items and review linked client uploads." actions={<><Button variant="outline" onClick={()=>void refresh()}><RefreshCw className="mr-2 h-4 w-4"/>Refresh</Button><Button disabled={!mayManage||!options.length||uncertain} onClick={()=>{setClientId(clientScope??"");setCreateOpen(true);}}><Plus className="mr-2 h-4 w-4"/>New request</Button></>}/>
    <p className="text-sm text-muted-foreground">{clientScope?"Selected client scope":"Practice-wide visible requests"} · Portal records only; notification delivery is separate.</p>
    {uncertain&&<p role="alert" className="text-sm text-destructive">Creation was not confirmed. Reconcile existing requests before reopening this workspace.</p>}
    {clients.isError&&<div role="alert" className="text-sm">Client options unavailable. <Button variant="outline" onClick={()=>void clients.refetch()}>Retry</Button></div>}
    <div className="flex flex-wrap gap-3 items-center"><Input className="w-full sm:max-w-sm" aria-label="Search document requests" placeholder="Search requests or clients" value={search} onChange={e=>setSearch(e.target.value)}/><Select value={filter} onValueChange={v=>{setFilter(v);setSelectedId(null);}}><SelectTrigger className="w-full sm:w-48"><SelectValue/></SelectTrigger><SelectContent>{[["open","Outstanding"],["all","All recorded statuses"],["fulfilled","Fulfilled"],["cancelled","Cancelled"]].map(([id,label])=><SelectItem value={id} key={id}>{label}</SelectItem>)}</SelectContent></Select></div>
    {requests.isError?<div role="alert" className="rounded border p-4">Request list unavailable. <Button variant="outline" onClick={()=>void requests.refetch()}>Retry</Button></div>:!ready?<p role="status">Loading requests…</p>:<Card className="workspace-panel"><CardHeader><CardTitle className="text-base">Request history</CardTitle><CardDescription>Showing {rows.length} of {requests.data.count} accessible records in this filter.</CardDescription></CardHeader><CardContent className="space-y-2">
      {visible.length===0?<p className="text-sm text-muted-foreground">No matching requests visible.</p>:visible.map(row=><div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border p-3" key={row.id}><div className="flex-1 min-w-[12rem]"><p className="text-sm font-medium break-words">{row.title}</p><p className="text-xs text-muted-foreground">{row.clients?.legal_name??"Client unavailable"} · {row.due_date?"Due "+row.due_date:"No recorded due date"}</p><p className="mt-1 text-xs break-words">{row.document_types.map(requestCategoryLabel).join(", ")||"General evidence"}</p></div><Badge variant="outline">{statusLabel(row.status)}</Badge><Button size="sm" variant={selectedId===row.id?"default":"outline"} onClick={()=>{if(requestedId){const next=new URLSearchParams(params);next.delete("request");setParams(next);}setSelectedId(row.id);}}>Review evidence</Button></div>)}
    </CardContent></Card>}
    {requestedId&&<div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm"><span role="status">{!validRequestedId||requested.isError||requested.isSuccess&&!requested.data?"Requested record unavailable in this client scope.":requested.isSuccess?"Showing the exact request from your work queue.":"Loading requested record…"}</span><div className="flex gap-2">{requested.isError&&<Button variant="outline" size="sm" onClick={()=>void requested.refetch()}>Retry</Button>}<Button variant="outline" size="sm" onClick={clearRequested}>Close requested record</Button></div></div>}
    {selected&&<RequestReview key={scopeKey+":"+selected.id+":"+selected.updated_at+":"+mayManage} request={selected} userId={user!.id} mayManage={mayManage} onChanged={refresh}/>}
    <Dialog open={createOpen&&mayManage} onOpenChange={value=>{if(!create.isPending)setCreateOpen(value);}}><DialogContent className="sm:max-w-lg max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>Create portal document request</DialogTitle></DialogHeader><div className="space-y-4">
      <div className="space-y-1"><label className="text-sm font-medium">Client</label><Select value={clientId} onValueChange={setClientId} disabled={!!clientScope||create.isPending}><SelectTrigger><SelectValue placeholder="Choose client"/></SelectTrigger><SelectContent>{options.map(c=><SelectItem value={c.id} key={c.id}>{c.legal_name}</SelectItem>)}</SelectContent></Select></div>
      <label className="space-y-1 text-sm font-medium">Title<Input value={title} maxLength={160} onChange={e=>setTitle(e.target.value)} placeholder="Year-end bank statements"/></label>
      <label className="space-y-1 text-sm font-medium">Specific evidence, period and instructions<Textarea value={description} maxLength={2000} onChange={e=>setDescription(e.target.value)}/></label>
      <fieldset className="space-y-2"><legend className="text-sm font-medium">Evidence categories</legend><div className="grid gap-2 sm:grid-cols-2">{evidenceCategories.map(c=><label key={c.id} className="flex items-start gap-2 rounded border p-2 text-sm"><Checkbox checked={categories.includes(c.id)} onCheckedChange={v=>setCategories(prev=>v===true?[...new Set([...prev,c.id])]:prev.filter(id=>id!==c.id))}/>{c.label}</label>)}</div></fieldset>
      <label className="space-y-1 text-sm font-medium">Due date (optional)<Input type="date" value={dueDate} onChange={e=>setDueDate(e.target.value)}/></label>
      <p className="text-xs text-muted-foreground">Creates an outstanding portal request, not an email notification. Specify individual document requirements in the instructions.</p>
    </div><DialogFooter><Button variant="outline" disabled={create.isPending} onClick={()=>setCreateOpen(false)}>Cancel</Button><Button disabled={!mayManage||uncertain||create.isPending||!clientId||!title.trim()||!categories.length} onClick={()=>create.mutate()}>{create.isPending?"Creating…":"Create portal request"}</Button></DialogFooter></DialogContent></Dialog>
  </div>;
}
