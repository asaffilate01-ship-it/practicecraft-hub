import {useEffect,useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {useNavigate} from "react-router-dom";
import {supabase} from "@/integrations/supabase/client";
import {useWorkspaceNavigation} from "@/hooks/useWorkspaceNavigation";
import {useClientContext} from "@/contexts/ClientContext";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogTrigger} from "@/components/ui/dialog";
import {Building2,Check} from "lucide-react";
import {cleanSearchTerm} from "@/lib/clientWorkspaceNavigation";

export function ClientSelector(){
  const nav=useWorkspaceNavigation();
  const navigate=useNavigate();
  const {selectedClientId,selectClient,clearClient}=useClientContext();
  const allowed=nav.hasWorkspace("/clients");
  const [open,setOpen]=useState(false),[search,setSearch]=useState(""),[debounced,setDebounced]=useState("");
  const cleaned=cleanSearchTerm(search);
  const scope=[nav.tenantId,nav.user?.id,allowed].join(":");
  useEffect(()=>{setOpen(false);setSearch("");setDebounced("");},[scope]);
  useEffect(()=>{const timer=setTimeout(()=>setDebounced(cleaned),200);return()=>clearTimeout(timer);},[cleaned]);
  const clients=useQuery({queryKey:["clients-selector",nav.tenantId,nav.user?.id,debounced],enabled:open&&allowed,queryFn:async()=>{
    let q=supabase.from("clients").select("id,legal_name,entity_type,status",{count:"exact"}).eq("tenant_id",nav.tenantId!).eq("status","active");
    if(debounced)q=q.ilike("legal_name","%"+debounced+"%");
    const result=await q.order("legal_name").limit(50);
    if(result.error||result.count==null)throw new Error("Client list unavailable.");
    return {rows:result.data,count:result.count};
  }});
  const selected=useQuery({queryKey:["selected-client-label",nav.tenantId,nav.user?.id,selectedClientId],enabled:allowed&&!!selectedClientId,queryFn:async()=>{
    const result=await supabase.from("clients").select("id,legal_name").eq("tenant_id",nav.tenantId!).eq("id",selectedClientId!).single();
    if(result.error||!result.data)throw new Error("Client unavailable.");
    return result.data;
  }});
  const label=selected.isSuccess&&!selected.isError?selected.data.legal_name:selectedClientId?"Selected client":"All clients";
  if(!allowed)return null;
  return <Dialog open={open} onOpenChange={v=>{setOpen(v);if(!v)setSearch("");}}><DialogTrigger asChild><Button variant="outline" className="min-h-11 min-w-11 gap-2 px-3" aria-label="Switch client"><Building2 className="h-4 w-4 shrink-0"/><span className="hidden max-w-[9rem] truncate text-sm xl:inline">{label}</span></Button></DialogTrigger>
    <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg"><DialogHeader><DialogTitle>Switch client workspace</DialogTitle><DialogDescription>Choose an active client in this practice, or return to the practice-wide client list. Switching opens the client record rather than retaining another client's period or document.</DialogDescription></DialogHeader>
    <Button variant="outline" className="min-h-11 justify-between" onClick={()=>{clearClient();setOpen(false);navigate("/clients");}}>All clients{!selectedClientId&&<Check className="h-4 w-4"/>}</Button>
    <Input autoFocus value={search} onChange={e=>setSearch(e.target.value)} aria-label="Find client" placeholder="Search legal name" maxLength={100}/>
    {clients.isError?<div role="alert">Client list unavailable. <Button variant="outline" onClick={()=>void clients.refetch()}>Retry</Button></div>:clients.isPending||clients.isFetching||cleaned!==debounced?<p role="status">Loading clients…</p>:clients.isSuccess?<div className="space-y-2"><p className="text-xs text-muted-foreground">Showing {clients.data.rows.length} of {clients.data.count} matching active clients.</p><div className="max-h-80 overflow-y-auto">{clients.data.rows.map(c=><button type="button" key={c.id} onClick={()=>{selectClient(c.id,c.legal_name);setOpen(false);navigate("/clients/"+c.id);}} className="flex min-h-12 w-full items-center justify-between gap-2 rounded-lg p-2 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"><span className="min-w-0"><span className="block truncate text-sm font-medium">{c.legal_name}</span><span className="text-xs text-muted-foreground">{c.entity_type.replace(/_/g," ")}</span></span>{selectedClientId===c.id&&<Check className="h-4 w-4 shrink-0"/>}</button>)}</div>{!clients.data.rows.length&&<p className="text-sm text-muted-foreground">No matching active clients.</p>}</div>:null}
    </DialogContent></Dialog>;
}
