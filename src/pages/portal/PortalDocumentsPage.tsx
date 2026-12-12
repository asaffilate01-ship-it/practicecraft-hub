import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { usePermissions } from "@/hooks/usePermissions";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FolderOpen, Upload, FileText, Download, Camera } from "lucide-react";
import { toast } from "sonner";
import { evidenceCategories, evidenceCategory, evidenceFilename, validateEvidenceBatch, type EvidenceCategory } from "@/lib/clientEvidence";
import { OPEN_REQUEST_STATUSES, acceptsRequestCategory, requestCategoryLabel, linkedEvidenceCategory, safeClientDocumentPath } from "@/lib/documentRequestFlow";
import { preflightEvidence, matchesUploadRecord, type UploadReference } from "@/lib/evidencePreflight";
import { useFeatures } from "@/portal/features/FeaturesProvider";
import { WorkspacePageHeader } from "@/components/layout/WorkspacePageHeader";

type Outcome = { reference?: UploadReference; name: string; status: "received" | "check" | "not attempted"; detail?: string };

export default function PortalDocumentsPage() {
  const { user } = useAuth();
  const features=useFeatures();
  const { tenantId, userKind, role, loading, can } = usePermissions();
  const allowed = !!user && !!tenantId && !loading && userKind === "portal" && ["client_admin", "client_user"].includes(role ?? "") && can("documents", "view") && features.documents===true;
  const mayUpload = allowed && can("documents", "upload");
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const [category, setCategory] = useState<EvidenceCategory>(evidenceCategory(params.get("category") ?? "receipt").id);
  const [requestId, setRequestId] = useState(params.get("request") ?? "none");
  const [files, setFiles] = useState<File[]>([]);
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [reconcile, setReconcile] = useState(false);
  const [checking,setChecking]=useState(false);
  const sending = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);

  const membership = useQuery({
    queryKey: ["portal-evidence-membership", tenantId, user?.id, role, allowed],
    enabled: allowed,
    queryFn: async () => {
      const { data, error } = await supabase.from("portal_users").select("tenant_id, client_id, portal_role")
        .eq("user_id", user!.id).eq("tenant_id", tenantId!).eq("status", "active").eq("portal_role", role!).single();
      if (error || !data?.client_id) throw error ?? new Error("Client workspace unavailable");
      return data;
    },
  });
  const clientId = allowed && membership.isSuccess && !membership.isError ? membership.data.client_id : null;
  const scope = mayUpload && clientId ? `${tenantId}:${clientId}:${user?.id}:${role}` : "";
  const scopeRef = useRef(scope);
  useEffect(() => {
    scopeRef.current = scope;
    setFiles([]);
    setOutcomes([]);
    setReconcile(false);
    setSearch("");
    setCategory(evidenceCategory(params.get("category")??"receipt").id);
    setRequestId(params.get("request")??"none");
    if (input.current) input.current.value = "";
    if (camera.current) camera.current.value = "";
    return () => { scopeRef.current = ""; };
  }, [scope]);
  const ready = allowed && !!clientId;
  const readScope=ready?`${tenantId}:${clientId}:${user?.id}:${role}`:"";
  const readScopeRef=useRef(readScope);
  useEffect(()=>{readScopeRef.current=readScope;return()=>{readScopeRef.current="";};},[readScope]);

  const documents = useQuery({
    queryKey: ["portal-documents", tenantId, clientId, user?.id, role, ready],
    enabled: ready,
    queryFn: async () => {
      const { data, error } = await supabase.from("documents")
        .select("id, filename, document_type, folder_path, mime_type, status, size_bytes, created_at, storage_path, request_id")
        .eq("tenant_id", tenantId!).eq("client_id", clientId!).order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return data;
    },
  });
  const requests = useQuery({
    queryKey: ["portal-evidence-requests", tenantId, clientId, user?.id, role, ready],
    enabled: ready,
    queryFn: async () => {
      const { data, error } = await supabase.from("document_requests").select("id, title, description, due_date, document_types")
        .eq("tenant_id", tenantId!).eq("client_id", clientId!).in("status", OPEN_REQUEST_STATUSES).order("due_date", { ascending: true }).limit(100);
      if (error) throw error;
      return data;
    },
  });
  const visibleRequests = requests.isSuccess && !requests.isError ? requests.data : [];
  const validRequest = requestId === "none" || visibleRequests.some(r => r.id === requestId);
  const selectedRequest = visibleRequests.find(r=>r.id===requestId);
  const validCategory = requestId === "none" || (!!selectedRequest && acceptsRequestCategory(selectedRequest.document_types,category));
  const chooseFiles = (incoming: FileList | null) => {
    if (busy || sending.current || reconcile) return;
    const selected = Array.from(incoming ?? []);
    if (!selected.length) return;
    try {
      validateEvidenceBatch(selected);
      setFiles(selected);
      setOutcomes([]);
    } catch (error) {
      setFiles([]);
      toast.error((error as Error).message);
    }
  };
  const refresh = async () => {
    await Promise.all([qc.invalidateQueries({ queryKey: ["portal-documents"] }), qc.invalidateQueries({ queryKey: ["portal-home-totals"] }), qc.invalidateQueries({ queryKey: ["home-portal-doc-requests"] }), qc.invalidateQueries({ queryKey: ["portal-evidence-requests"] })]);
  };

  const upload = async () => {
    if (!scope || scopeRef.current !== scope || !mayUpload || !validRequest || !validCategory || reconcile || sending.current || !files.length || !clientId || !user || !tenantId) return;
    sending.current = true;
    setBusy(true);
    setOutcomes([]);
    const results: Outcome[] = [];
    let stopped = false;
    try {
      const batch=await preflightEvidence(files);
      if(scopeRef.current!==scope)throw new Error("Client workspace changed");
      const auth = await supabase.auth.getUser();
      if (auth.error || auth.data.user?.id !== user.id || scopeRef.current !== scope) throw new Error("Your session changed. Sign in again.");
      const active = await supabase.from("portal_users").select("client_id, tenant_id, portal_role").eq("user_id", user.id)
        .eq("tenant_id", tenantId).eq("client_id", clientId).eq("status", "active").eq("portal_role", role!).single();
      if (active.error || !active.data) throw new Error("Your client access could not be confirmed.");
      const chosen = evidenceCategory(category);
      if (requestId !== "none") {
        const request = await supabase.from("document_requests").select("id, document_types").eq("tenant_id", tenantId).eq("client_id", clientId).eq("id", requestId).in("status", OPEN_REQUEST_STATUSES).single();
        if (request.error || !request.data) throw new Error("The request is no longer available. Refresh before uploading.");
        if (!acceptsRequestCategory(request.data.document_types, chosen.id)) throw new Error("Choose a document category accepted by this request.");
      }
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (stopped || scopeRef.current !== scope) { results.push({ name: file.name, status: "not attempted" }); continue; }
        const id = crypto.randomUUID();
        const storagePath = `${tenantId}/${clientId}/portal/${chosen.id}/${id}_${evidenceFilename(file.name)}`;
        const reference:UploadReference={id,storage_path:storagePath,filename:file.name,size_bytes:file.size,mime_type:batch[i].mime,request_id:requestId==="none"?null:requestId,document_type:chosen.type,folder_path:`/portal/${chosen.id}`};
        try {
          const stored = await supabase.storage.from("client-documents").upload(storagePath, file, { contentType: batch[i].mime, upsert: false });
          if (stored.error) throw stored.error;
          if (scopeRef.current !== scope) throw new Error("Client context changed");
          const saved = await supabase.from("documents").insert({
            id, tenant_id: tenantId, client_id: clientId, uploaded_by_user_id: user.id,
            filename: file.name, mime_type: batch[i].mime, size_bytes: file.size, storage_path: storagePath,
            document_type: chosen.type, status: "pending", folder_path: `/portal/${chosen.id}`,
            request_id: requestId === "none" ? null : requestId,
          }).select("id").single();
          if (saved.error || saved.data?.id!==id) throw saved.error ?? new Error("Upload record not confirmed");
          results.push({ name: file.name, status: "received", reference });
        } catch {
          stopped = true;
          results.push({ name: file.name, reference, status: "check", detail: "Save could not be confirmed. Check with your practice before resending." });
        }
        if (scopeRef.current === scope) setOutcomes([...results]);
      }
      if (scopeRef.current === scope) {
        setOutcomes(results);
        setFiles([]);
        setReconcile(stopped);
        if (input.current) input.current.value = "";
        if (camera.current) camera.current.value = "";
        if (!stopped) toast.success("Documents received for review. They have not been posted to your accounts.");
      }
    } catch (error) {
      if (scopeRef.current === scope) toast.error(error instanceof Error ? error.message : "Upload unavailable");
    } finally {
      sending.current = false;
      setBusy(false);
      await refresh();
    }
  };
  const checkOriginal=async()=>{
    if(!scope||scopeRef.current!==scope||!reconcile||checking||sending.current||!user||!tenantId||!clientId)return;
    setChecking(true);
    try{
      const identity=await supabase.auth.getUser();
      if(identity.error||identity.data.user?.id!==user.id||scopeRef.current!==scope)throw new Error("Session changed");
      const active=await supabase.from("portal_users").select("id").eq("user_id",user.id).eq("tenant_id",tenantId).eq("client_id",clientId).eq("portal_role",role!).eq("status","active").single();
      if(active.error||!active.data||scopeRef.current!==scope)throw new Error("Client access unavailable");
      const updated:Outcome[]=[];
      for(const outcome of outcomes){
        if(outcome.status!=="check"||!outcome.reference){updated.push(outcome);continue;}
        const record=await supabase.from("documents").select("id,storage_path,filename,size_bytes,mime_type,request_id,document_type,folder_path").eq("tenant_id",tenantId).eq("client_id",clientId).eq("uploaded_by_user_id",user.id).eq("id",outcome.reference.id).maybeSingle();
        if(scopeRef.current!==scope)return;
        if(!record.error&&matchesUploadRecord(outcome.reference,record.data))updated.push({...outcome,status:"received",detail:"Original document metadata confirmed. File contents have not been independently checked."});
        else updated.push({...outcome,detail:"Original save remains uncertain. Contact your practice using the reference below."});
      }
      if(scopeRef.current!==scope)return;
      setOutcomes(updated);
      setReconcile(updated.some(o=>o.status==="check"));
      await refresh();
    }catch(error){if(scopeRef.current===scope)toast.error((error as Error).message);}
    finally{setChecking(false);}
  };
  const rows = (documents.isSuccess && !documents.isError ? documents.data : []).filter(d => d.filename.toLowerCase().includes(search.toLowerCase()));
  const download = async (doc: typeof rows[number]) => {
    if (!ready || !user || !clientId || !tenantId || !safeClientDocumentPath(doc.storage_path,tenantId,clientId)) { toast.error("Ask your practice to provide this document securely."); return; }
    const identity = await supabase.auth.getUser();
    if (identity.error || identity.data.user?.id !== user.id) { toast.error("Sign in again."); return; }
    const fresh=await supabase.from("documents").select("storage_path").eq("tenant_id",tenantId).eq("client_id",clientId).eq("id",doc.id).single();
    if(fresh.error||fresh.data.storage_path!==doc.storage_path||readScopeRef.current!==readScope){toast.error("Document changed or unavailable. Refresh first.");return;}
    const signed = await supabase.storage.from("client-documents").createSignedUrl(doc.storage_path, 60,{download:true});
    if (signed.error || !signed.data?.signedUrl) { toast.error("Document unavailable."); return; }
    if (readScopeRef.current === readScope && readScope) window.open(signed.data.signedUrl, "_blank", "noopener,noreferrer");
  };

  if (!ready) return <div className="p-4" role="status">{loading || (allowed && membership.isPending) ? "Loading your secure document workspace…" : "Document workspace unavailable."}{membership.isError && <Button variant="outline" onClick={() => void membership.refetch()}>Retry</Button>}</div>;

  return <div className="space-y-5 p-3 sm:p-6">
    <WorkspacePageHeader eyebrow="Client workspace" title="Send documents" description="Send your financial records securely to your accounting team. Uploads remain pending until the practice checks them." />
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <Card className="workspace-panel"><CardHeader><CardTitle className="text-base">1. Choose evidence</CardTitle><CardDescription>Choose a category so your bookkeeper or accountant can identify the records.</CardDescription></CardHeader>
        <CardContent className="space-y-4"><div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{evidenceCategories.map(item =>
          <button type="button" key={item.id} disabled={busy || !mayUpload || reconcile} aria-pressed={category === item.id} onClick={() => setCategory(item.id)}
            className={`min-h-16 rounded-lg border p-3 text-left focus-visible:ring-2 focus-visible:ring-ring ${category === item.id ? "border-primary bg-primary/5" : "hover:bg-muted/40"}`}><span className="block text-sm font-semibold">{item.label}</span><span className="block text-xs text-muted-foreground">{item.hint}</span></button>)}</div>
          <div className="space-y-2"><Label htmlFor="evidence-request">Link an outstanding request (optional)</Label><Select value={requestId} onValueChange={setRequestId} disabled={busy || reconcile || !mayUpload}><SelectTrigger id="evidence-request"><SelectValue placeholder="Choose a request" /></SelectTrigger><SelectContent><SelectItem value="none">General upload</SelectItem>{visibleRequests.map(r => <SelectItem key={r.id} value={r.id}>{r.title}</SelectItem>)}</SelectContent></Select>
            {!validRequest && <p role="alert" className="text-sm text-destructive">Request unavailable. Choose General upload or an active request.</p>}
            {selectedRequest && <p className="text-xs text-muted-foreground">Requested: {selectedRequest.document_types.map(requestCategoryLabel).join(", ")||"Any evidence requested by your practice"}</p>}
            {validRequest&&!validCategory&&<p role="alert" className="text-sm text-destructive">Select a requested category, or ask your practice to clarify an unmapped requirement.</p>}
          </div>
        </CardContent></Card>
      <Card className="workspace-panel"><CardHeader><CardTitle className="text-base">2. Add your files</CardTitle><CardDescription>Up to 10 files, 20 MB each. PDF, JPG, PNG, WebP, CSV (UTF-8 or compatible text), Excel and Word.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-xl border border-dashed p-4"><Label htmlFor="evidence-files">Select documents</Label><Input id="evidence-files" ref={input} type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.csv,.xls,.xlsx,.doc,.docx" disabled={busy || reconcile || !mayUpload} onChange={e => chooseFiles(e.target.files)} className="mt-2" />
            <input ref={camera} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" aria-label="Take receipt photo" disabled={busy || reconcile || !mayUpload} onChange={e => { setCategory("receipt"); chooseFiles(e.target.files); }} />
            <Button type="button" variant="outline" className="mt-3 min-h-11 gap-2" disabled={busy || reconcile || !mayUpload} onClick={() => camera.current?.click()}><Camera className="h-4 w-4" /> Take a receipt photo</Button>
          </div>
          {files.length > 0 && <div className="space-y-2 text-sm">{files.map((file, i) => <div key={i} className="break-all rounded border p-2">{file.name}</div>)}</div>}
          {outcomes.length > 0 && <div role="status" className="space-y-2 text-sm">{outcomes.map((outcome,i) => <div key={i} className="rounded border p-2"><div className="break-all">{outcome.name}</div><Badge variant={outcome.status === "check" ? "destructive" : "secondary"}>{outcome.status}</Badge>{outcome.detail && <p className="text-xs text-muted-foreground">{outcome.detail}</p>}{outcome.reference&&<p className="break-all text-xs text-muted-foreground">Reference: {outcome.reference.id}</p>}</div>)}</div>}
          {reconcile && <div role="alert" className="space-y-2 text-sm"><p>An upload was not confirmed. Check the original reference before resending. This checks metadata only, not stored file integrity.</p><Button variant="outline" disabled={checking||busy} onClick={()=>void checkOriginal()}>{checking?"Checking…":"Check original upload"}</Button></div>}
          <Button className="min-h-11 w-full gap-2" disabled={busy || reconcile || !mayUpload || !validRequest || !validCategory || files.length === 0} onClick={() => void upload()}><Upload className="h-4 w-4" />{busy ? "Sending documents…" : `Send ${files.length || ""} documents`}</Button>
          <p className="text-xs text-muted-foreground">Files undergo local format and exact within-batch duplicate checks, not malware scanning. Your files remain evidence; requests are not automatically completed.</p>
        </CardContent></Card>
    </div>
    <Card className="workspace-panel"><CardHeader><CardTitle className="text-base">Outstanding requests</CardTitle><CardDescription>What your accountant still needs. Up to 100 visible requests.</CardDescription></CardHeader><CardContent className="space-y-2">
      {requests.isError ? <div role="alert">Requests unavailable. <Button variant="outline" onClick={() => void requests.refetch()}>Retry</Button></div> : requests.isPending ? <p>Loading requests…</p> : !visibleRequests.length ? <p className="text-sm text-muted-foreground">No outstanding requests visible.</p> : visibleRequests.map(r => <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"><div className="min-w-0"><p className="font-medium text-sm">{r.title}</p><p className="text-xs text-muted-foreground">{r.due_date ? `Due ${r.due_date}` : "No recorded deadline"}{r.description ? ` · ${r.description}` : ""}</p></div><Button variant="outline" disabled={!mayUpload || busy || reconcile} onClick={() => { setRequestId(r.id); document.getElementById("evidence-files")?.focus(); }}>Attach evidence</Button></div>)}
    </CardContent></Card>
    <Card className="workspace-panel"><CardHeader><CardTitle className="text-base">Recent documents</CardTitle><CardDescription>Latest 200 accessible records, including their recorded review status.</CardDescription></CardHeader><CardContent className="space-y-3"><Input aria-label="Search recent documents" placeholder="Search filenames" value={search} onChange={e => setSearch(e.target.value)} />
      {documents.isError ? <div role="alert">Document history unavailable. <Button variant="outline" onClick={() => void documents.refetch()}>Retry</Button></div> : documents.isPending ? <p>Loading documents…</p> : rows.length === 0 ? <div className="py-6 text-center text-sm text-muted-foreground"><FolderOpen className="mx-auto mb-2 h-6 w-6" />No matching documents visible.</div> :
        rows.map(doc => <div key={doc.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"><div className="flex min-w-0 flex-1 items-center gap-2"><FileText className="h-4 w-4 shrink-0 text-primary" /><div className="min-w-0"><p className="break-all text-sm font-medium">{doc.filename}</p><p className="text-xs text-muted-foreground">{(linkedEvidenceCategory(doc)?evidenceCategory(linkedEvidenceCategory(doc)).label:doc.document_type.replace(/_/g," "))} · {doc.created_at.slice(0,10)} · {(doc.size_bytes / 1024).toFixed(0)} KB</p></div></div><Badge variant="secondary">{doc.status.replace(/_/g, " ")}</Badge><Button variant="ghost" size="icon" aria-label={`Download ${doc.filename}`} onClick={() => void download(doc)}><Download className="h-4 w-4" /></Button></div>)}
    </CardContent></Card>
  </div>;
}
