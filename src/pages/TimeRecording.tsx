import {useEffect,useRef,useState} from "react";
import {useQuery,useMutation,useQueryClient} from "@tanstack/react-query";
import {Link} from "react-router-dom";
import {supabase} from "@/integrations/supabase/client";
import {useWorkspaceNavigation} from "@/hooks/useWorkspaceNavigation";
import {useClientContext} from "@/contexts/ClientContext";
import {londonAccountingDate} from "@/lib/bookkeepingHandoff";
import {buildTimeEntry,elapsedSeconds,timerMinutes,recentTimeWindow} from "@/lib/timeRecording";
import {timeReport} from "@/lib/practiceReporting";
import {WorkspacePageHeader} from "@/components/layout/WorkspacePageHeader";
import {Card,CardContent,CardHeader,CardTitle} from "@/components/ui/card";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Label} from "@/components/ui/label";
import {Badge} from "@/components/ui/badge";
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from "@/components/ui/select";
import {Clock,Play,Square,RefreshCw} from "lucide-react";
import {toast} from "sonner";

const duration=(m:number)=>Math.floor(m/60)+"h "+m%60+"m";
const money=(p:number)=>new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"}).format(p/100);
const initial=(clientId:string)=>({description:"",date:londonAccountingDate(),minutes:"",clientId,billable:true,rate:""});
export default function TimeRecording(){
  const nav=useWorkspaceNavigation();
  const {selectedClientId,selectedClientName}=useClientContext();
  if(nav.loading)return <p role="status">Checking time workspace access…</p>;
  if(!nav.user||!nav.tenantId||!nav.hasWorkspace("/time"))return <p role="status">Time workspace unavailable.</p>;
  const canEdit=nav.access.can("tasks","edit");
  return <OwnTimeWorkspace key={JSON.stringify([nav.tenantId,nav.user.id,nav.access.role,selectedClientId,canEdit])} tenantId={nav.tenantId} userId={nav.user.id} role={nav.access.role??""} selectedClientId={selectedClientId||""} selectedClientName={selectedClientName||""} canEdit={canEdit} canViewReports={nav.hasWorkspace("/reports")}/>;
}

function OwnTimeWorkspace({tenantId,userId,role,selectedClientId,selectedClientName,canEdit,canViewReports}:{tenantId:string;userId:string;role:string;selectedClientId:string;selectedClientName:string;canEdit:boolean;canViewReports:boolean}){
  const qc=useQueryClient();
  const [form,setForm]=useState(()=>initial(selectedClientId));
  const [uncertain,setUncertain]=useState<string|null>(null);
  const [start,setStart]=useState<number|null>(null);
  const [seconds,setSeconds]=useState(0);
  const active=useRef(true),busy=useRef(false);
  useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
  useEffect(()=>{
    if(start===null)return;
    const tick=()=>setSeconds(elapsedSeconds(start,performance.now()));
    tick();const interval=window.setInterval(tick,1000);
    return()=>window.clearInterval(interval);
  },[start]);
  const today=londonAccountingDate();
  const range=recentTimeWindow(today);
  const scope=[tenantId,userId,role,selectedClientId];
  const entriesQ=useQuery({
    queryKey:["time-entries",...scope,range.from,range.to],
    queryFn:async()=>{
      let q=supabase.from("time_entries").select("id,client_id,date,description,duration_minutes,is_billable,rate_pence,status",{count:"exact"}).eq("tenant_id",tenantId).eq("user_id",userId).gte("date",range.from).lte("date",range.to);
      if(selectedClientId)q=q.eq("client_id",selectedClientId);
      const {data,error,count}=await q.order("date",{ascending:false}).order("created_at",{ascending:false}).limit(500);
      if(error||!data||count==null)throw new Error("Time records unavailable");
      return {rows:data,count};
    }
  });
  const clientsQ=useQuery({
    queryKey:["time-client-options",...scope,canEdit],
    enabled:canEdit,
    queryFn:async()=>{
      let q=supabase.from("clients").select("id,legal_name",{count:"exact"}).eq("tenant_id",tenantId).eq("status","active");
      if(selectedClientId)q=q.eq("id",selectedClientId);
      const {data,error,count}=await q.order("legal_name");
      if(error||!data||count!==data.length)throw new Error("Complete client options unavailable");
      return data;
    }
  });
  const clients=clientsQ.isSuccess&&!clientsQ.isError?clientsQ.data:[];
  const ready=canEdit&&clientsQ.isSuccess&&!clientsQ.isError&&entriesQ.isSuccess&&!entriesQ.isError&&!uncertain;
  const rows=entriesQ.isSuccess&&!entriesQ.isError?entriesQ.data.rows:[];
  const complete=entriesQ.isSuccess&&!entriesQ.isError&&entriesQ.data.count===rows.length;
  const summary=(()=>{if(!complete)return null;try{return timeReport(rows);}catch{return null;}})();
  const todaySummary=(()=>{if(!complete)return null;try{return timeReport(rows.filter(r=>r.date===today));}catch{return null;}})();
  const preview=(()=>{try{return {entry:buildTimeEntry(form,today),error:""};}catch(e){return {entry:null,error:(e as Error).message};}})();
  const save=useMutation({
    mutationFn:async()=>{
      if(!ready||!active.current||start!==null||!busy.current)throw new Error("Time entry is not ready");
      const entry=buildTimeEntry(form,londonAccountingDate());
      if((selectedClientId&&entry.client_id!==selectedClientId)||(entry.client_id&&!clients.some(c=>c.id===entry.client_id)))throw new Error("Choose an authorised client");
      const identity=await supabase.auth.getUser();
      if(identity.error||identity.data.user?.id!==userId||!active.current)throw new Error("Session or workspace changed");
      const entryId=crypto.randomUUID();
      if(active.current)setUncertain(entryId);
      const {data,error}=await supabase.from("time_entries").insert({...entry,id:entryId,tenant_id:tenantId,user_id:userId}).select("id").single();
      if(error||data?.id!==entryId){throw new Error("Draft save not confirmed. Inspect the recorded entries before retrying.");}
    },
    onSuccess:()=>{void qc.invalidateQueries({queryKey:["time-entries"]});void qc.invalidateQueries({queryKey:["practice-report-time"]});if(active.current){setUncertain(null);setForm(initial(selectedClientId));toast.success("Time draft recorded");}},
    onError:(e:Error)=>{void qc.invalidateQueries({queryKey:["time-entries"]});if(active.current)toast.error(e.message);},
    onSettled:()=>{busy.current=false;}
  });
  function stop(){
    if(start===null)return;
    const elapsed=elapsedSeconds(start,performance.now());setStart(null);setSeconds(0);
    try{setForm(f=>({...f,minutes:String(timerMinutes(elapsed))}));}catch(e){toast.error((e as Error).message);}
  }
  return <div className="space-y-6">
    <WorkspacePageHeader eyebrow="Practice delivery" title="My time recording" icon={Clock} description="Record your own billable and non-billable work as drafts."/>
    <p className="text-sm text-muted-foreground">{selectedClientId?selectedClientName||"Selected client":"All your authorised entries"} · Last seven London calendar dates: {range.from} to {range.to}. Only saved records are included.</p>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {[["Today",todaySummary?duration(todaySummary.minutes):"—"],["Last seven days",summary?duration(summary.minutes):"—"],["Billable time",summary?duration(summary.billableMinutes):"—"],["Rated billable value",summary?money(summary.recordedValuePence):"—"]].map(([label,value])=><Card key={label}><CardContent className="space-y-1 p-4"><p className="text-sm text-muted-foreground">{label}</p><p className="text-2xl font-semibold tabular-nums">{value}</p></CardContent></Card>)}
    </div>
    {summary&&<p className="text-xs text-muted-foreground">Unrated billable time: {duration(summary.unratedMinutes)}. Rated time is not revenue or verified WIP.</p>}
    {!summary&&<p role="status" className="text-sm text-muted-foreground">Summary unavailable until complete, valid records are loaded.</p>}
    {uncertain&&<div role="alert" className="rounded-lg border p-4 text-sm space-y-2"><p>Previous save not confirmed. Check the original record before retrying.</p><Button variant="outline" disabled={save.isPending} onClick={async()=>{const result=await supabase.from("time_entries").select("id").eq("tenant_id",tenantId).eq("user_id",userId).eq("id",uncertain).maybeSingle();if(!active.current)return;if(result.error||!result.data){toast.error("Save remains uncertain; ask a practice administrator to inspect this entry before retrying.");return;}setForm(initial(selectedClientId));setUncertain(null);void entriesQ.refetch();toast.success("Original time draft confirmed");}}>Check original entry</Button><p className="break-all text-xs text-muted-foreground">Reference: {uncertain}</p></div>}
    {canEdit&&<Card><CardHeader><CardTitle className="text-base">New time draft</CardTitle><p className="text-sm text-muted-foreground">The timer is local to this workspace. Leaving or switching client discards unsaved time. Review the date and whole-minute duration before saving.</p></CardHeader><CardContent className="space-y-4">
      {clientsQ.isError&&<p role="alert">Client options unavailable. <Button variant="outline" onClick={()=>void clientsQ.refetch()}>Retry</Button></p>}
      <fieldset disabled={!ready||save.isPending} className="space-y-4">
        <div className="space-y-1"><Label htmlFor="time-description">Work description</Label><Input id="time-description" maxLength={1000} value={form.description} onChange={e=>setForm({...form,description:e.target.value})} placeholder="What did you work on?"/></div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1"><Label>Client</Label><Select value={form.clientId||"internal"} disabled={!!selectedClientId||start!==null} onValueChange={v=>setForm({...form,clientId:v==="internal"?"":v})}><SelectTrigger aria-label="Time client"><SelectValue placeholder="Choose client"/></SelectTrigger><SelectContent>{!selectedClientId&&<SelectItem value="internal">Internal / no client</SelectItem>}{clients.map(c=><SelectItem key={c.id} value={c.id}>{c.legal_name}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-1"><Label htmlFor="time-date">Work date</Label><Input id="time-date" type="date" max={today} disabled={start!==null} value={form.date} onChange={e=>setForm({...form,date:e.target.value})}/></div>
          <div className="space-y-1"><Label htmlFor="time-minutes">Minutes</Label><Input id="time-minutes" inputMode="numeric" disabled={start!==null} value={form.minutes} onChange={e=>setForm({...form,minutes:e.target.value})}/></div>
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={form.billable} onChange={e=>setForm({...form,billable:e.target.checked,rate:e.target.checked?form.rate:""})}/>Billable</label>
          {form.billable&&<div className="space-y-1"><Label htmlFor="time-rate">Hourly fee rate (£, optional)</Label><Input id="time-rate" inputMode="decimal" value={form.rate} onChange={e=>setForm({...form,rate:e.target.value})}/></div>}
        </div>
        <div className="flex flex-wrap gap-2">
          {start===null?<Button variant="outline" className="min-h-11" onClick={()=>{setSeconds(0);setStart(performance.now());setForm(f=>({...f,date:londonAccountingDate(),minutes:""}));}}><Play className="mr-2 h-4 w-4"/>Start timer</Button>:<Button variant="outline" className="min-h-11" onClick={stop}><Square className="mr-2 h-4 w-4"/>Stop · {Math.floor(seconds/60)}:{String(seconds%60).padStart(2,"0")}</Button>}
          <Button className="min-h-11" disabled={!ready||!preview.entry||start!==null||save.isPending} onClick={()=>{if(busy.current)return;busy.current=true;save.mutate();}}>{save.isPending?"Saving…":"Save draft"}</Button>
        </div>
        {start===null&&preview.error&&<p role="status" className="text-sm text-muted-foreground">{preview.error}</p>}
      </fieldset>
    </CardContent></Card>}
    <Card><CardHeader><div className="flex flex-wrap items-center justify-between gap-2"><CardTitle className="text-base">Your recorded entries</CardTitle><Button variant="outline" disabled={entriesQ.isFetching} onClick={()=>void entriesQ.refetch()}><RefreshCw className="mr-2 h-4 w-4"/>Refresh</Button></div></CardHeader><CardContent className="space-y-3">
      {entriesQ.isError?<p role="alert">Time entries unavailable. Retry.</p>:entriesQ.isPending?<p role="status">Loading time records…</p>:<>
      <p className="text-sm text-muted-foreground">Showing {rows.length} of {entriesQ.data.count} entries in this period.</p>
      {rows.length===0&&<p>No entries in this period.</p>}
      {rows.map(e=><article key={e.id} className="space-y-2 rounded-lg border p-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><span className="break-words font-medium">{e.description||"No description"}</span><span className="tabular-nums">{duration(e.duration_minutes)}</span></div><div className="flex flex-wrap gap-2 text-muted-foreground"><span>{e.date}</span><span>{e.client_id?clients.find(c=>c.id===e.client_id)?.legal_name||(selectedClientId===e.client_id?selectedClientName:"Client-linked entry"):"Internal"}</span><Badge variant="outline">{e.is_billable?"Billable":"Non-billable"}</Badge><Badge variant="outline">Recorded {e.status}</Badge></div>{e.is_billable&&<p>{e.rate_pence==null?"Rate not recorded":money(e.rate_pence)+" / hour"}</p>}</article>)}
      </>}
    </CardContent></Card>
    {canViewReports&&<Button asChild variant="outline"><Link to="/reports">Open practice performance reports</Link></Button>}
    <p className="text-sm text-muted-foreground">Fee allocation and verified WIP reporting remain separate from time drafts.</p>
  </div>;
}
