import {useEffect,useRef,useState} from "react";
import {useQuery,useMutation,useQueryClient} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
import type {Tables} from "@/integrations/supabase/types";
import {useAuth} from "@/contexts/AuthContext";
import {usePermissions} from "@/hooks/usePermissions";
import {Button} from "@/components/ui/button";
import {Badge} from "@/components/ui/badge";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {Card,CardContent,CardHeader,CardTitle,CardDescription} from "@/components/ui/card";
import {Select,SelectTrigger,SelectValue,SelectContent,SelectItem} from "@/components/ui/select";
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogFooter} from "@/components/ui/dialog";
import {WorkspacePageHeader} from "@/components/layout/WorkspacePageHeader";
import {Plus,RefreshCw,List,Columns3,ArrowRight} from "lucide-react";
import {toast} from "sonner";
import {londonAccountingDate} from "@/lib/bookkeepingHandoff";
import {TASK_STATES,TASK_PRIORITIES,taskLabels,filterTask,validateTaskForm,taskCompletionDate,isTaskClosed,type TaskFilter,type TaskForm} from "@/lib/taskWorkflow";

type Props={clientId:string|null;taskId?:string|null;compact?:boolean};
type Row=Pick<Tables<"tasks">,"id"|"tenant_id"|"client_id"|"title"|"description"|"priority"|"status"|"due_date"|"assigned_to_user_id"|"completed_at"|"updated_at"> & {clients:{legal_name:string}|null};
const columns="id,tenant_id,client_id,title,description,priority,status,due_date,assigned_to_user_id,completed_at,updated_at,clients(legal_name)" as const;
const empty=(clientId:string|null):TaskForm=>({title:"",description:"",priority:"medium",dueDate:"",clientId:clientId??"general",status:"todo"});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function TaskWorkspace({clientId,taskId,compact=false}:Props){
  const {user}=useAuth();
  const {tenantId,loading,userKind,can}=usePermissions();
  const allowed=!!user&&!!tenantId&&!loading&&userKind==="staff"&&can("tasks","view");
  if(!allowed)return <p role="status">{loading?"Checking task access…":"Task workspace access unavailable."}</p>;
  return <Workspace key={JSON.stringify([tenantId,user?.id,clientId,taskId])} tenantId={tenantId!} userId={user!.id} clientId={clientId} taskId={taskId??null} compact={compact} mayEdit={can("tasks","edit")} mayClients={can("clients","view")}/>;
}

function Workspace({tenantId,userId,clientId,taskId,compact,mayEdit,mayClients}:{tenantId:string;userId:string;clientId:string|null;taskId:string|null;compact:boolean;mayEdit:boolean;mayClients:boolean}){
  const qc=useQueryClient();
  const [view,setView]=useState<"list"|"board">("list");
  const [filter,setFilter]=useState<TaskFilter>("open");
  const [search,setSearch]=useState("");
  const [form,setForm]=useState<TaskForm>(()=>empty(clientId));
  const [editing,setEditing]=useState<Row|null>(null);
  const [show,setShow]=useState(false);
  const [uncertain,setUncertain]=useState(false);
  const active=useRef(true),editable=useRef(mayEdit);editable.current=mayEdit;
  useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
  const validScope=clientId===null||uuid.test(clientId);
  const client=useQuery({queryKey:["task-client-scope",tenantId,userId,clientId],enabled:validScope&&!!clientId&&mayClients,queryFn:async()=>{
    const result=await supabase.from("clients").select("id,legal_name,status").eq("tenant_id",tenantId).eq("id",clientId!).single();
    if(result.error||!result.data)throw new Error("Client scope unavailable.");
    return result.data;
  }});
  const scopeReady=validScope&&(!clientId||(!mayClients||client.isSuccess&&!client.isError));
  const tasks=useQuery({queryKey:["tasks","workspace",tenantId,userId,clientId],enabled:scopeReady,queryFn:async()=>{
    let q=supabase.from("tasks").select(columns,{count:"exact"}).eq("tenant_id",tenantId);
    if(clientId)q=q.eq("client_id",clientId);
    const result=await q.order("due_date",{ascending:true,nullsFirst:false}).order("created_at",{ascending:false}).limit(300);
    if(result.error||result.count==null)throw new Error("Task list unavailable.");
    return {rows:result.data,count:result.count};
  }});
  const direct=useQuery({queryKey:["tasks","direct",tenantId,userId,clientId,taskId],enabled:scopeReady&&!!taskId&&uuid.test(taskId),queryFn:async()=>{
    let q=supabase.from("tasks").select(columns).eq("tenant_id",tenantId).eq("id",taskId!);
    if(clientId)q=q.eq("client_id",clientId);
    const result=await q.maybeSingle();
    if(result.error)throw result.error;
    return result.data;
  }});
  const clients=useQuery({queryKey:["task-client-options",tenantId,userId,clientId],enabled:mayEdit&&mayClients&&scopeReady,queryFn:async()=>{
    let q=supabase.from("clients").select("id,legal_name",{count:"exact"}).eq("tenant_id",tenantId).eq("status","active");
    if(clientId)q=q.eq("id",clientId);
    const result=await q.order("legal_name").limit(500);
    if(result.error||result.count==null||result.count!==result.data.length)throw new Error("Complete active client options unavailable.");
    return result.data;
  }});
  const options=clients.isSuccess&&!clients.isError?clients.data:[];
  const rows:Row[]=tasks.isSuccess&&!tasks.isError?tasks.data.rows:[];
  const selected:Row|null=direct.isSuccess&&!direct.isError?direct.data:null;
  const shown=rows.filter(row=>filterTask(row,filter,search,userId,londonAccountingDate()));
  const refresh=async()=>{await Promise.all(["tasks","client-tasks","client-tasks-count","client-workspace-counts","client-activity-timeline","practice-operations","global-practice-search"].map(key=>qc.invalidateQueries({queryKey:[key]})));};
  const begin=(row?:Row)=>{
    if(!mayEdit||uncertain)return;
    setEditing(row??null);
    setForm(row?{title:row.title,description:row.description??"",priority:row.priority,dueDate:row.due_date??"",clientId:row.client_id??"general",status:row.status}:empty(clientId));setShow(true);
  };
  const save=useMutation({mutationFn:async()=>{
    if(!mayEdit||!editable.current||!active.current||uncertain||!scopeReady)throw new Error("Task editing is unavailable.");
    const payload=validateTaskForm(form);
    const identity=await supabase.auth.getUser();
    if(identity.error||identity.data.user?.id!==userId||!active.current||!editable.current)throw new Error("Session or permission changed.");
    if(editing){
      let q=supabase.from("tasks").update({...payload,completed_at:taskCompletionDate(payload.status,editing)}).eq("tenant_id",tenantId).eq("id",editing.id).eq("updated_at",editing.updated_at);
      q=editing.client_id?q.eq("client_id",editing.client_id):q.is("client_id",null);
      const result=await q.select("id").single();
      if(result.error||!result.data){setUncertain(true);throw new Error("Task update could not be confirmed. Refresh and reconcile the current record before retrying.");}
    }else{
      const destination=form.clientId==="general"?null:form.clientId;
      if(clientId!==null&&destination!==clientId)throw new Error("Choose the current client.");
      if(destination){
        if(!mayClients||!options.some(c=>c.id===destination))throw new Error("Select an authorised active client.");
        const fresh=await supabase.from("clients").select("id").eq("tenant_id",tenantId).eq("id",destination).eq("status","active").single();
        if(fresh.error||!fresh.data||!active.current||!editable.current)throw new Error("Client scope changed.");
      }
      const result=await supabase.from("tasks").insert({...payload,tenant_id:tenantId,client_id:destination,assigned_to_user_id:userId,completed_at:taskCompletionDate(payload.status)}).select("id").single();
      if(result.error||!result.data){setUncertain(true);throw new Error("Task creation could not be confirmed. Reconcile existing records before retrying.");}
    }
  },onSuccess:async()=>{await refresh();if(active.current){setShow(false);setEditing(null);toast.success("Task saved.");}},onError:(e:Error)=>{void refresh();toast.error(e.message);}});
  const actions=<><Button variant="outline" onClick={()=>void refresh()}><RefreshCw className="mr-2 h-4 w-4"/>Refresh</Button><Button disabled={!mayEdit||uncertain||!scopeReady||(!!clientId&&!options.length)} onClick={()=>begin()}><Plus className="mr-2 h-4 w-4"/>New task</Button></>;
  function taskCard(row:Row){
    const overdue=!isTaskClosed(row.status)&&!!row.due_date&&row.due_date<londonAccountingDate();
    return <div key={row.id} className="rounded-lg border bg-card p-3 space-y-2"><div className="flex flex-wrap justify-between gap-2"><p className="min-w-0 flex-1 break-words text-sm font-semibold">{row.title}</p><Badge variant={row.priority==="urgent"?"destructive":"outline"}>{row.priority}</Badge></div><p className="text-xs text-muted-foreground">{row.client_id?(row.clients?.legal_name??"Client-linked task"):"Practice task"} · {row.assigned_to_user_id===userId?"Assigned to me":row.assigned_to_user_id?"Assigned to staff":"Unassigned"}</p><p className={overdue?"text-xs text-destructive":"text-xs text-muted-foreground"}>{row.due_date?(overdue?"Overdue · ":"Due ")+row.due_date:"No recorded deadline"}</p><div className="flex flex-wrap items-center justify-between gap-2"><Badge variant="secondary">{taskLabels[row.status]}</Badge><Button variant="outline" size="sm" onClick={()=>{setEditing(row);setForm({title:row.title,description:row.description??"",priority:row.priority,dueDate:row.due_date??"",clientId:row.client_id??"general",status:row.status});setShow(true);}} className="min-h-11">{mayEdit?"Open task":"View task"}<ArrowRight className="ml-2 h-3.5 w-3.5"/></Button></div></div>;
  }
  return <div className="space-y-4">
    {compact?<div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Client tasks</h2><div className="flex flex-wrap gap-2">{actions}</div></div>:<WorkspacePageHeader eyebrow="Practice workflow" title="Tasks" description="Prioritise client jobs, see deadlines and update recorded task status. Completion is not regulatory acceptance." actions={actions}/>}
    {!scopeReady&&<p role="alert" className="text-sm">Client scope not confirmed. {client.isError&&<Button variant="outline" onClick={()=>void client.refetch()}>Retry</Button>}</p>}
    {uncertain&&<p role="alert" className="text-sm text-destructive">A save was not confirmed. Check the current records before reopening this workspace.</p>}
    {taskId&&<Card className="workspace-panel"><CardHeader><CardTitle className="text-base">Requested task</CardTitle><CardDescription>Direct record from your work queue or search.</CardDescription></CardHeader><CardContent>{!uuid.test(taskId)||direct.isError||direct.isSuccess&&!selected?<p role="alert">The requested task is unavailable in this client scope. {direct.isError&&<Button variant="outline" onClick={()=>void direct.refetch()}>Retry</Button>}</p>:selected?taskCard(selected):<p role="status">Loading requested task…</p>}</CardContent></Card>}
    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,12rem)_auto]"><Input value={search} onChange={e=>setSearch(e.target.value)} aria-label="Search tasks" placeholder="Search task title or description"/><Select value={filter} onValueChange={v=>setFilter(v as TaskFilter)}><SelectTrigger aria-label="Filter tasks"><SelectValue/></SelectTrigger><SelectContent>{[["open","Open tasks"],["mine","Assigned to me"],["overdue","Overdue"],["closed","Closed"],["all","All recorded tasks"]].map(([id,label])=><SelectItem value={id} key={id}>{label}</SelectItem>)}</SelectContent></Select><div className="flex gap-1"><Button variant={view==="list"?"default":"outline"} aria-pressed={view==="list"} aria-label="List view" onClick={()=>setView("list")}><List className="h-4 w-4"/></Button><Button variant={view==="board"?"default":"outline"} aria-pressed={view==="board"} aria-label="Board view" onClick={()=>setView("board")}><Columns3 className="h-4 w-4"/></Button></div></div>
    {tasks.isError?<div role="alert">Task list unavailable. <Button variant="outline" onClick={()=>void tasks.refetch()}>Retry</Button></div>:tasks.isSuccess?<><p className="text-xs text-muted-foreground">Showing {shown.length} matching tasks in the first {rows.length} of {tasks.data.count} visible records. Filters apply to these records.</p>{!shown.length?<Card><CardContent className="p-6 text-sm text-muted-foreground">No matching tasks visible.</CardContent></Card>:view==="list"?<div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{shown.map(taskCard)}</div>:<div className="flex gap-3 overflow-x-auto pb-3">{TASK_STATES.map(status=>{const group=shown.filter(row=>row.status===status);return <section key={status} className="w-[min(82vw,18rem)] shrink-0 rounded-xl border bg-muted/20 p-3 space-y-3"><h3 className="text-sm font-semibold">{taskLabels[status]} ({group.length})</h3>{group.map(taskCard)}</section>;})}</div>}</>:<p role="status">Loading authorised tasks…</p>}
    <Dialog open={show} onOpenChange={v=>{if(!save.isPending)setShow(v);}}><DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>{editing?"Task record":"New task"}</DialogTitle><DialogDescription>{editing?"Review the task and update its recorded work status.":"New tasks are assigned to you. Verify the client before saving."}</DialogDescription></DialogHeader><div className="space-y-3">
      <label className="space-y-1 text-sm">Title<Input maxLength={160} disabled={!mayEdit||save.isPending} value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></label>
      <label className="space-y-1 text-sm">Description<Textarea maxLength={3000} disabled={!mayEdit||save.isPending} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></label>
      {editing?<p className="text-sm">Client: {editing.client_id?editing.clients?.legal_name??"Client linked":"Practice task"}</p>:<div className="space-y-1"><label className="text-sm">Client</label><Select value={form.clientId} disabled={!!clientId||!mayEdit||save.isPending} onValueChange={v=>setForm({...form,clientId:v})}><SelectTrigger><SelectValue placeholder="Choose client"/></SelectTrigger><SelectContent>{!clientId&&<SelectItem value="general">Practice task</SelectItem>}{options.map(c=><SelectItem key={c.id} value={c.id}>{c.legal_name}</SelectItem>)}</SelectContent></Select>{clients.isError&&<p role="alert" className="text-xs">Client choices unavailable.</p>}</div>}
      <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1"><label className="text-sm">Priority</label><Select value={form.priority} disabled={!mayEdit||save.isPending} onValueChange={v=>setForm({...form,priority:v})}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent>{TASK_PRIORITIES.map(p=><SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent></Select></div><div className="space-y-1"><label className="text-sm">Status</label><Select value={form.status} disabled={!mayEdit||save.isPending} onValueChange={v=>setForm({...form,status:v})}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent>{TASK_STATES.map(s=><SelectItem key={s} value={s}>{taskLabels[s]}</SelectItem>)}</SelectContent></Select></div></div>
      <label className="space-y-1 text-sm">Due date<Input type="date" disabled={!mayEdit||save.isPending} value={form.dueDate} onChange={e=>setForm({...form,dueDate:e.target.value})}/></label>
    </div><DialogFooter><Button variant="outline" disabled={save.isPending} onClick={()=>setShow(false)}>Close</Button>{mayEdit&&<Button disabled={!form.title.trim()||uncertain||save.isPending} onClick={()=>save.mutate()}>{save.isPending?"Saving…":"Save task"}</Button>}</DialogFooter></DialogContent></Dialog>
  </div>;
}
