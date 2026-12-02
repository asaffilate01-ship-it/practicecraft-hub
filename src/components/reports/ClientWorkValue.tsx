import {useMemo} from "react";
import {useQuery} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
import {useWorkspaceNavigation} from "@/hooks/useWorkspaceNavigation";
import {clientWorkValue} from "@/lib/clientWorkValue";
import {Card,CardHeader,CardTitle,CardContent} from "@/components/ui/card";
import {Button} from "@/components/ui/button";
import {Badge} from "@/components/ui/badge";

const money=(p:number)=>new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"}).format(p/100);
const duration=(m:number)=>Math.floor(m/60)+"h "+m%60+"m";
type Invoice=Parameters<typeof clientWorkValue>[0][number];
type Time=Parameters<typeof clientWorkValue>[1][number];
export function ClientWorkValue({today,clientId,invoices,entries}:{today:string;clientId:string|null;invoices:readonly Invoice[];entries:readonly Time[]}){
  const nav=useWorkspaceNavigation();
  const {tenantId,user}=nav;
  const allowed=!!tenantId&&!!user&&!nav.loading&&nav.hasWorkspace("/reports")&&nav.hasWorkspace("/billing")&&nav.hasWorkspace("/time")&&nav.access.can("clients","view");
  const ids=useMemo(()=>Array.from(new Set([...invoices,...entries].map(row=>row.client_id).filter((id):id is string=>!!id))).sort(),[invoices,entries]);
  const q=useQuery({
    queryKey:["client-work-value-names",tenantId,user?.id,nav.access.role,clientId,ids,allowed],
    enabled:allowed,
    queryFn:async()=>{
      const clients:{id:string;legal_name:string}[]=[];
      for(let offset=0;offset<ids.length;offset+=100){
        const batch=ids.slice(offset,offset+100);
        const result=await supabase.from("clients").select("id,legal_name",{count:"exact"}).eq("tenant_id",tenantId!).in("id",batch);
        if(result.error||!result.data||result.count!==batch.length||result.data.length!==batch.length)throw new Error("Complete authorised client records unavailable");
        clients.push(...result.data);
      }
      return clients;
    }
  });
  const comparison=useMemo(()=>{if(!allowed||!q.isSuccess||q.isError)return null;try{return clientWorkValue(invoices,entries,q.data,today);}catch{return null;}},[allowed,q.isSuccess,q.isError,q.data,invoices,entries,today]);
  if(!allowed)return null;
  return <Card><CardHeader><div className="flex flex-wrap items-center justify-between gap-2"><CardTitle className="text-base">Client fee and work-value review</CardTitle><Button variant="outline" disabled={q.isFetching} onClick={()=>void q.refetch()}>Refresh client names</Button></div><p className="text-sm text-muted-foreground">Compare issued net fees with recorded time values for the selected period. These figures are not allocated fees, realised recovery, profit or accounting WIP. No assumed hourly rates.</p></CardHeader><CardContent className="space-y-3">
    {q.isError?<p role="alert">Complete valid source data unavailable. Narrow the period or retry.</p>:q.isPending?<p role="status">Loading authorised client records…</p>:comparison===null?<p role="alert">Comparison unavailable: invalid or incomplete source records.</p>:<>
      <p className="text-sm text-muted-foreground">{invoices.length} invoice records · {entries.length} time entries · {comparison.length} groups</p>
      {comparison.length===0&&<p>No records in this period.</p>}
      {comparison.map(row=><article key={row.clientId??"internal"} className="rounded-xl border p-4 space-y-3">
        <div className="flex flex-wrap justify-between gap-2"><h3 className="font-semibold break-words">{row.name}</h3><Badge variant="outline">{row.entryCount} time entries</Badge></div>
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4 text-sm">
          <div><dt className="text-muted-foreground">Issued fees ex VAT</dt><dd className="font-semibold tabular-nums">{money(row.fees.issuedNetPence)}</dd></div>
          <div><dt className="text-muted-foreground">Recorded outstanding</dt><dd className="font-semibold tabular-nums">{money(row.fees.outstandingPence)}</dd></div>
          <div><dt className="text-muted-foreground">Approved rated time</dt><dd className="font-semibold tabular-nums">{money(row.approved.recordedValuePence)}</dd></div>
          <div><dt className="text-muted-foreground">Draft rated time</dt><dd className="font-semibold tabular-nums">{money(row.draft.recordedValuePence)}</dd></div>
        </dl>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground"><span>Total recorded time: {duration(row.all.minutes)}</span><span>Unrated billable: {duration(row.all.unratedMinutes)}</span><span>Other recorded statuses: {duration(row.other.minutes)} / {money(row.other.recordedValuePence)} rated value</span></div>
      </article>)}
    </>}
  </CardContent></Card>;
}
