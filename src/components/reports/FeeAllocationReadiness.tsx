import {useMemo,useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
import {useWorkspaceNavigation} from "@/hooks/useWorkspaceNavigation";
import {feeAllocationReadiness,type FeeTimeRecord,type FeeTaskEvidence,type FeeReadinessReason} from "@/lib/feeAllocationReadiness";
import {Card,CardContent,CardHeader,CardTitle} from "@/components/ui/card";
import {Button} from "@/components/ui/button";
import {Badge} from "@/components/ui/badge";
import {Link} from "react-router-dom";
import {FeeAllocationPreview} from "./FeeAllocationPreview";

const labels:Record<FeeReadinessReason,string>={
  approval_required:"Draft — independent review required",
  status_not_supported:"Recorded status not approved",
  client_missing:"Client not recorded",
  rate_missing:"Fee rate not recorded",
  task_not_linked:"Task not linked",
  task_unavailable:"Linked task unavailable",
  task_client_mismatch:"Linked task belongs to a different client",
  invalid_date_or_duration:"Invalid recorded date, duration or rate"
};
const money=(p:number)=>new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"}).format(p/100);
export function FeeAllocationReadiness({entries,clientId}:{entries:readonly FeeTimeRecord[];clientId:string|null}){
  const nav=useWorkspaceNavigation();
  const {tenantId,user}=nav;
  const allowed=!!tenantId&&!!user&&!nav.loading&&nav.hasWorkspace("/reports")&&nav.hasWorkspace("/time")&&nav.hasWorkspace("/billing")&&nav.access.can("tasks","approve")&&nav.access.can("clients","view");
  const [expanded,setExpanded]=useState(false);
  const [filter,setFilter]=useState<"review"|"candidate">("review");
  const [visible,setVisible]=useState(25);
  const [selectedEntry,setSelectedEntry]=useState<string|null>(null);
  const ids=useMemo(()=>Array.from(new Set(entries.filter(e=>e.is_billable&&e.task_id).map(e=>e.task_id!))).sort(),[entries]);
  const q=useQuery({
    queryKey:["fee-allocation-task-evidence",tenantId,user?.id,nav.access.role,clientId,ids,allowed],
    enabled:allowed&&expanded,
    queryFn:async()=>{
      const tasks:FeeTaskEvidence[]=[];
      for(let offset=0;offset<ids.length;offset+=100){
        let query=supabase.from("tasks").select("id,client_id",{count:"exact"}).eq("tenant_id",tenantId!).in("id",ids.slice(offset,offset+100));
        if(clientId)query=query.eq("client_id",clientId);
        const result=await query;
        if(result.error||!result.data||result.count!==result.data.length)throw new Error("Task evidence unavailable");
        tasks.push(...result.data);
      }
      return tasks;
    }
  });
  const report=useMemo(()=>{
    if(!allowed||!expanded||!q.isSuccess||q.isError)return null;
    try{return feeAllocationReadiness(entries,q.data);}catch{return null;}
  },[allowed,expanded,q.isSuccess,q.isError,q.data,entries]);
  if(!allowed)return null;
  const rows=report?.rows.filter(row=>row.kind===filter).sort((a,b)=>a.entry.date.localeCompare(b.entry.date)||a.entry.id.localeCompare(b.entry.id))??[];
  return <Card><CardHeader><div className="flex flex-wrap items-center justify-between gap-3"><CardTitle className="text-base">Fee allocation evidence review</CardTitle><Button variant="outline" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>{expanded?"Hide review":"Inspect readiness"}</Button></div><p className="text-sm text-muted-foreground">Check recorded approval status, client, fee rate and linked task evidence before considering allocation. A candidate is not an allocated fee, verified WIP, write-off or approval decision.</p></CardHeader>
    {expanded&&<CardContent className="space-y-4">
      {q.isError?<div role="alert"><p>Task evidence unavailable. No readiness result can be relied on.</p><Button variant="outline" onClick={()=>void q.refetch()}>Retry</Button></div>:q.isPending?<p role="status">Checking authorised task records…</p>:!report?<p role="alert">Invalid or incomplete source data; review unavailable.</p>:<>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[[report.reviewCount,"Needs review"],[report.candidateCount,"Evidence candidates"],[report.nonbillableCount,"Non-billable entries"]].map(([n,label])=><div key={label} className="rounded-lg border p-3"><p className="text-sm text-muted-foreground">{label}</p><p className="text-2xl font-semibold tabular-nums">{n}</p></div>)}
        </div>
        <p className="text-sm text-muted-foreground">Checked {entries.length} authorised time entries in the reporting period. Missing or inaccessible task records are not treated as evidence.</p>
        <div className="flex flex-wrap gap-2"><Button aria-pressed={filter==="review"} variant={filter==="review"?"default":"outline"} onClick={()=>{setFilter("review");setVisible(25);}}>Needs review</Button><Button aria-pressed={filter==="candidate"} variant={filter==="candidate"?"default":"outline"} onClick={()=>{setFilter("candidate");setVisible(25);}}>Evidence candidates</Button><Button variant="outline" disabled={q.isFetching} onClick={()=>void q.refetch()}>Refresh task evidence</Button></div>
        <p role="status" className="text-sm">Showing {Math.min(visible,rows.length)} of {rows.length} entries.</p>
        {rows.map((row,index)=>index<visible&&<article key={row.entry.id} className="rounded-lg border p-3 space-y-2 text-sm">
          <div className="flex flex-wrap justify-between gap-2"><span className="font-semibold">{row.entry.date} · {row.entry.duration_minutes} min</span><Badge variant="outline">{row.entry.status}</Badge></div>
          <p>Recorded fee value: {row.valuePence===null?"Unavailable":money(row.valuePence)}</p>
          {row.reasons.length?<ul className="list-disc pl-5">{row.reasons.map(reason=><li key={reason}>{labels[reason]}</li>)}</ul>:<p>Recorded evidence checks passed; allocation history and authorisation still required.</p>}
          <p className="break-all text-xs text-muted-foreground">Time reference: {row.entry.id}</p>
          {row.kind==="candidate"&&row.entry.client_id&&<><Button variant="outline" aria-expanded={selectedEntry===row.entry.id} onClick={()=>setSelectedEntry(v=>v===row.entry.id?null:row.entry.id)}>{selectedEntry===row.entry.id?"Close comparison":"Inspect invoice lines"}</Button>{selectedEntry===row.entry.id&&<FeeAllocationPreview key={row.entry.id} entryId={row.entry.id} clientId={row.entry.client_id}/>}</>}
        </article>)}
        {visible<rows.length&&<Button variant="outline" onClick={()=>setVisible(v=>v+25)}>Show more entries</Button>}
        <Button asChild variant="outline"><Link to="/time">Open own time recording</Link></Button>
      </>}
    </CardContent>}
  </Card>;
}
