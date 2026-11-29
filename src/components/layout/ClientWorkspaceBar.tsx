import {useQuery} from "@tanstack/react-query";
import {useLocation,useNavigate,Link} from "react-router-dom";
import {Building2,ListTodo,CircleAlert,FileText,X} from "lucide-react";
import {Badge} from "@/components/ui/badge";
import {Button} from "@/components/ui/button";
import {useClientContext} from "@/contexts/ClientContext";
import {useWorkspaceNavigation} from "@/hooks/useWorkspaceNavigation";
import {supabase} from "@/integrations/supabase/client";
import {cn} from "@/lib/utils";
import {clientWorkspacePaths,clientWorkspaceHref,entityLabels} from "@/lib/clientWorkspaceNavigation";
import {activeWorkspacePath} from "@/lib/practiceNavigation";
import {londonAccountingDate} from "@/lib/bookkeepingHandoff";

export function ClientWorkspaceBar(){
  const navigate=useNavigate(),location=useLocation();
  const {selectedClientId,clearClient}=useClientContext();
  const nav=useWorkspaceNavigation();
  const allowed=nav.hasWorkspace("/clients")&&!!selectedClientId;
  const client=useQuery({queryKey:["client-workspace-bar",nav.tenantId,nav.user?.id,selectedClientId],enabled:allowed,queryFn:async()=>{
    const result=await supabase.from("clients").select("id,legal_name,entity_type,status,company_number").eq("tenant_id",nav.tenantId!).eq("id",selectedClientId!).single();
    if(result.error||!result.data)throw new Error("Client workspace unavailable.");
    return result.data;
  }});
  const ready=allowed&&client.isSuccess&&!client.isError;
  const mayTasks=nav.hasWorkspace("/tasks"),maySubmissions=nav.hasWorkspace("/submissions");
  const totals=useQuery({queryKey:["client-workspace-counts",nav.tenantId,nav.user?.id,selectedClientId,mayTasks,maySubmissions],enabled:ready&&(mayTasks||maySubmissions),queryFn:async()=>{
    const result:{open?:number;overdue?:number;queued?:number;errors:string[]}={errors:[]};
    const today=londonAccountingDate();
    const pending=["todo","in_progress","awaiting_client","awaiting_hmrc"] as const;
    if(mayTasks){
      const [open,overdue]=await Promise.all([
        supabase.from("tasks").select("id",{head:true,count:"exact"}).eq("tenant_id",nav.tenantId!).eq("client_id",selectedClientId!).in("status",[...pending]),
        supabase.from("tasks").select("id",{head:true,count:"exact"}).eq("tenant_id",nav.tenantId!).eq("client_id",selectedClientId!).in("status",[...pending]).lt("due_date",today),
      ]);
      if(open.error||overdue.error||open.count==null||overdue.count==null)result.errors.push("task counts");
      else{result.open=open.count;result.overdue=overdue.count;}
    }
    if(maySubmissions){
      const queued=await supabase.from("submission_jobs").select("id",{head:true,count:"exact"}).eq("tenant_id",nav.tenantId!).eq("client_id",selectedClientId!).eq("status","queued");
      if(queued.error||queued.count==null)result.errors.push("submission counts");else result.queued=queued.count;
    }
    return result;
  },staleTime:30000});
  if(!allowed)return null;
  const reset=()=>{clearClient();navigate("/clients");};
  if(!ready)return <section className="flex flex-wrap items-center justify-between gap-2 border-b bg-card p-3 text-sm" aria-label="Selected client workspace"><span role="status">{client.isError?"Selected client could not be verified.":"Checking selected client…"}</span><div className="flex gap-2">{client.isError&&<Button variant="outline" size="sm" onClick={()=>void client.refetch()}>Retry</Button>}<Button variant="outline" size="sm" onClick={reset}>All clients</Button></div></section>;
  const row=client.data;
  const links=clientWorkspacePaths(row.entity_type).flatMap(path=>{const item=nav.workspaces.find(item=>item.url===path);return item?[item]:[];});
  const current=activeWorkspacePath(location.pathname,nav.workspaces.map(item=>item.url));
  return <section className="border-b border-border/80 bg-card/95 px-3 py-2 sm:px-5 lg:px-7" aria-label="Selected client workspace">
    <div className="mx-auto max-w-[1540px] space-y-2 xl:flex xl:items-center xl:gap-3 xl:space-y-0">
      <div className="flex min-w-0 items-center gap-2 xl:max-w-[16rem] xl:shrink-0">
        <Link to={"/clients/"+row.id} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg focus-visible:ring-2 focus-visible:ring-ring">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground"><Building2 className="h-4 w-4"/></span>
          <span className="min-w-0"><span className="block truncate text-sm font-semibold">{row.legal_name}</span><span className="block truncate text-xs text-muted-foreground">{entityLabels[row.entity_type]??row.entity_type} · {row.status.replace(/_/g," ")}</span></span>
        </Link>
        <Button variant="ghost" size="icon" aria-label="Return to all clients" className="min-h-11 min-w-11 shrink-0 xl:hidden" onClick={reset}><X className="h-4 w-4"/></Button>
      </div>
      <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto pb-1 xl:pb-0">
        {links.map(item=><Link key={item.url} to={clientWorkspaceHref(item.url,row.id)} aria-current={current===item.url?"page":undefined} className={cn("flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-medium hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",current===item.url&&"bg-accent text-accent-foreground")}><item.icon className="h-3.5 w-3.5"/>{item.title}</Link>)}
      </div>
      {(mayTasks||maySubmissions)&&<div className="flex flex-wrap items-center gap-1.5 xl:shrink-0">
        {mayTasks&&<Badge variant="outline" className="gap-1"><ListTodo className="h-3 w-3"/>{totals.data?.open??"—"} open</Badge>}
        {mayTasks&&typeof totals.data?.overdue==="number"&&totals.data.overdue>0&&<Badge variant="destructive" className="gap-1"><CircleAlert className="h-3 w-3"/>{totals.data.overdue} overdue</Badge>}
        {maySubmissions&&<Badge variant="outline" className="gap-1"><FileText className="h-3 w-3"/>{totals.data?.queued??"—"} queued</Badge>}
        {(totals.isError||!!totals.data?.errors.length)&&<Button variant="ghost" size="sm" onClick={()=>void totals.refetch()} className="text-xs">Counts unavailable · retry</Button>}
      </div>}
      <Button variant="ghost" size="icon" className="hidden min-h-11 min-w-11 xl:inline-flex" onClick={reset} aria-label="Return to all clients"><X className="h-4 w-4"/></Button>
    </div>
  </section>;
}
