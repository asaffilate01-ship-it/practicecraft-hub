import {useEffect,useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {useNavigate} from "react-router-dom";
import {Building2,CheckSquare,Search,Users,ArrowRight} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogTrigger} from "@/components/ui/dialog";
import {Input} from "@/components/ui/input";
import {supabase} from "@/integrations/supabase/client";
import {useWorkspaceNavigation} from "@/hooks/useWorkspaceNavigation";
import {useClientContext} from "@/contexts/ClientContext";
import {searchWorkspaces} from "@/lib/practiceNavigation";
import {cleanSearchTerm,exactTaskHref} from "@/lib/clientWorkspaceNavigation";

type Result={id:string;kind:"client"|"company"|"task";title:string;subtitle:string;href:string;clientId:string|null};
export function GlobalPracticeSearch(){
  const nav=useWorkspaceNavigation();
  const {selectClient,clearClient}=useClientContext();
  const navigate=useNavigate();
  const [open,setOpen]=useState(false),[term,setTerm]=useState(""),[debounced,setDebounced]=useState("");
  const cleaned=cleanSearchTerm(term);
  const scope=[nav.tenantId,nav.user?.id,nav.access.staff].join(":");
  useEffect(()=>{setOpen(false);setTerm("");setDebounced("");},[scope]);
  useEffect(()=>{
    const onKey=(e:KeyboardEvent)=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k"&&nav.access.staff){e.preventDefault();setOpen(true);}};
    window.addEventListener("keydown",onKey);return()=>window.removeEventListener("keydown",onKey);
  },[nav.access.staff]);
  useEffect(()=>{const timer=window.setTimeout(()=>setDebounced(cleaned),200);return()=>window.clearTimeout(timer);},[cleaned]);
  const enabledKinds=[nav.hasWorkspace("/clients")?"client":"",nav.hasWorkspace("/secretarial")?"company":"",nav.hasWorkspace("/tasks")?"task":""].filter(Boolean);
  const result=useQuery({queryKey:["global-practice-search",nav.tenantId,nav.user?.id,enabledKinds.join(","),debounced],enabled:open&&nav.access.staff&&debounced.length>=2&&enabledKinds.length>0,queryFn:async()=>{
    const rows:Result[]=[];const errors:string[]=[];const pattern="%"+debounced+"%";const tenant=nav.tenantId!;
    const queries:Promise<void>[]=[];
    if(enabledKinds.includes("client"))queries.push((async()=>{
      const data=await supabase.from("clients").select("id,legal_name,entity_type,company_number,status").eq("tenant_id",tenant).ilike("legal_name",pattern).order("legal_name").limit(8);
      if(data.error){errors.push("Clients");return;}
      rows.push(...data.data.map(c=>({id:"client-"+c.id,kind:"client" as const,title:c.legal_name,subtitle:c.entity_type.replace(/_/g," ")+" · "+(c.company_number||c.status),href:"/clients/"+c.id,clientId:c.id})));
    })());
    if(enabledKinds.includes("company"))queries.push((async()=>{
      const [names,numbers]=await Promise.all([
        supabase.from("company_profiles").select("client_id,company_name,company_number,company_status").eq("tenant_id",tenant).ilike("company_name",pattern).limit(6),
        supabase.from("company_profiles").select("client_id,company_name,company_number,company_status").eq("tenant_id",tenant).ilike("company_number",pattern).limit(6),
      ]);
      if(names.error||numbers.error){errors.push("Company records");return;}
      const unique=new Map([...names.data,...numbers.data].map(c=>[c.client_id,c]));
      rows.push(...[...unique.values()].map(c=>({id:"company-"+c.client_id,kind:"company" as const,title:c.company_name,subtitle:"Company "+c.company_number+" · "+c.company_status,href:"/secretarial/companies/"+c.client_id,clientId:c.client_id})));
    })());
    if(enabledKinds.includes("task"))queries.push((async()=>{
      const data=await supabase.from("tasks").select("id,title,status,due_date,client_id").eq("tenant_id",tenant).ilike("title",pattern).order("due_date").limit(8);
      if(data.error){errors.push("Tasks");return;}
      rows.push(...data.data.map(t=>({id:"task-"+t.id,kind:"task" as const,title:t.title,subtitle:t.status.replace(/_/g," ")+(t.due_date?" · due "+t.due_date:""),href:exactTaskHref(t.id,t.client_id),clientId:t.client_id})));
    })());
    await Promise.all(queries);
    return {rows,errors};
  }});
  const modules=searchWorkspaces(nav.access,term).slice(0,14);
  const choose=(href:string,row?:Result)=>{
    if(!nav.access.staff)return;
    if(row?.kind==="client"&&row.clientId)selectClient(row.clientId,row.title);
    else if(row)clearClient();
    navigate(href);setOpen(false);setTerm("");
  };
  if(!nav.access.staff)return null;
  const fresh=cleaned===debounced;
  const groups=[{kind:"client",label:"Clients",icon:Users},{kind:"company",label:"Company records",icon:Building2},{kind:"task",label:"Tasks",icon:CheckSquare}];
  return <Dialog open={open} onOpenChange={v=>{setOpen(v);if(!v)setTerm("");}}>
    <DialogTrigger asChild><Button variant="outline" className="min-h-11 min-w-11 gap-2 px-3 sm:min-w-[10rem] lg:min-w-[15rem]" aria-label="Search workspaces and practice records"><Search className="h-4 w-4 shrink-0"/><span className="hidden sm:inline text-sm text-muted-foreground">Find anything</span><kbd className="ml-auto hidden rounded border px-1 text-xs text-muted-foreground xl:inline">Ctrl K</kbd></Button></DialogTrigger>
    <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl p-4 sm:p-6"><DialogHeader><DialogTitle>Go to a workspace or record</DialogTitle><DialogDescription>Search accessible modules, clients, company records and tasks across this practice.</DialogDescription></DialogHeader>
      <Input autoFocus aria-label="Search workspaces and records" value={term} maxLength={100} onChange={e=>setTerm(e.target.value)} placeholder="e.g. payroll, VAT, client name, task title" className="h-12"/>
      {modules.length>0&&<section><p className="mb-2 text-xs font-medium text-muted-foreground">Workspaces</p><div className="grid gap-1 sm:grid-cols-2">{modules.map(m=><Button key={m.url} variant="ghost" className="min-h-11 h-auto justify-start gap-2 text-left whitespace-normal" onClick={()=>choose(m.url)}><m.icon className="h-4 w-4 shrink-0"/><span className="flex-1">{m.title}</span><ArrowRight className="h-3 w-3 text-muted-foreground"/></Button>)}</div></section>}
      {cleaned.length<2?<p className="text-xs text-muted-foreground">Enter two or more characters to search practice records.</p>:!fresh||result.isFetching?<p role="status" className="text-sm text-muted-foreground">Searching authorised records…</p>:result.isError?<div role="alert" className="text-sm">Search unavailable. <Button variant="outline" size="sm" onClick={()=>void result.refetch()}>Retry</Button></div>:result.isSuccess?<div className="space-y-3">
        {result.data.errors.length>0&&<p role="alert" className="text-xs text-destructive">Unavailable: {result.data.errors.join(", ")}. Other results may be incomplete. <Button variant="ghost" size="sm" onClick={()=>void result.refetch()}>Retry</Button></p>}
        {!result.data.rows.length&&<p className="text-sm text-muted-foreground">No matching records in this bounded search.</p>}
        {groups.map(g=>{const rows=result.data.rows.filter(row=>row.kind===g.kind);return rows.length?<section key={g.kind}><p className="mb-1 text-xs font-medium text-muted-foreground">{g.label}</p>{rows.map(row=><button type="button" key={row.id} className="flex min-h-12 w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring" onClick={()=>choose(row.href,row)}><g.icon className="h-4 w-4 shrink-0"/><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{row.title}</span><span className="block truncate text-xs text-muted-foreground">{row.subtitle}</span></span><ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground"/></button>)}</section>:null;})}
      </div>:null}
    </DialogContent>
  </Dialog>;
}
