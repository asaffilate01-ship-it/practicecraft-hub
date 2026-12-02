import {useQuery} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
import {useWorkspaceNavigation} from "@/hooks/useWorkspaceNavigation";
import {clientWorkValue} from "@/lib/clientWorkValue";
import {Card,CardHeader,CardTitle,CardContent} from "@/components/ui/card";
import {Button} from "@/components/ui/button";
import {Badge} from "@/components/ui/badge";

const money=(p:number)=>new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"}).format(p/100);
const duration=(m:number)=>Math.floor(m/60)+"h "+m%60+"m";
const limit=1000;
export function ClientWorkValue({from,to,today,clientId}:{from:string;to:string;today:string;clientId:string|null}){
  const nav=useWorkspaceNavigation();
  const {tenantId,user}=nav;
  const allowed=!!tenantId&&!!user&&!nav.loading&&nav.hasWorkspace("/reports")&&nav.hasWorkspace("/billing")&&nav.hasWorkspace("/time")&&nav.access.can("clients","view");
  const q=useQuery({
    queryKey:["client-work-value",tenantId,user?.id,nav.access.role,clientId,from,to,today,allowed],
    enabled:allowed,
    queryFn:async()=>{
      let invoices=supabase.from("invoices").select("client_id,subtotal,vat_amount,total,amount_paid,status,due_date",{count:"exact"}).eq("tenant_id",tenantId!).gte("issue_date",from).lte("issue_date",to);
      let entries=supabase.from("time_entries").select("client_id,duration_minutes,is_billable,rate_pence,status",{count:"exact"}).eq("tenant_id",tenantId!).gte("date",from).lte("date",to);
      if(clientId){invoices=invoices.eq("client_id",clientId);entries=entries.eq("client_id",clientId);}
      const [i,t]=await Promise.all([invoices.limit(limit),entries.limit(limit)]);
      if(i.error||t.error||!i.data||!t.data||i.count!==i.data.length||t.count!==t.data.length)throw new Error("Complete authorised source records unavailable");
      const ids=Array.from(new Set([...i.data,...t.data].map(row=>row.client_id).filter((id):id is string=>!!id)));
      const clients:{id:string;legal_name:string}[]=[];
      for(let offset=0;offset<ids.length;offset+=100){
        const batch=ids.slice(offset,offset+100);
        const result=await supabase.from("clients").select("id,legal_name",{count:"exact"}).eq("tenant_id",tenantId!).in("id",batch);
        if(result.error||!result.data||result.count!==batch.length||result.data.length!==batch.length)throw new Error("Complete authorised client records unavailable");
        clients.push(...result.data);
      }
      return {rows:clientWorkValue(i.data,t.data,clients,today),invoices:i.count,entries:t.count};
    }
  });
  if(!allowed)return null;
  return <Card><CardHeader><div className="flex flex-wrap items-center justify-between gap-2"><CardTitle className="text-base">Client fee and work-value review</CardTitle><Button variant="outline" disabled={q.isFetching} onClick={()=>void q.refetch()}>Refresh comparison</Button></div><p className="text-sm text-muted-foreground">Compare issued net fees with recorded time values for the selected period. These figures are not allocated fees, realised recovery, profit or accounting WIP. No assumed hourly rates.</p></CardHeader><CardContent className="space-y-3">
    {q.isError?<p role="alert">Complete valid source data unavailable. Narrow the period or retry.</p>:q.isPending?<p role="status">Loading authorised client records…</p>:q.data&&<>
      <p className="text-sm text-muted-foreground">{q.data.invoices} invoice records · {q.data.entries} time entries · {q.data.rows.length} groups</p>
      {q.data.rows.length===0&&<p>No records in this period.</p>}
      {q.data.rows.map(row=><article key={row.clientId??"internal"} className="rounded-xl border p-4 space-y-3">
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
