import {useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {Link} from "react-router-dom";
import {supabase} from "@/integrations/supabase/client";
import {useWorkspaceNavigation} from "@/hooks/useWorkspaceNavigation";
import {useClientContext} from "@/contexts/ClientContext";
import {londonAccountingDate} from "@/lib/bookkeepingHandoff";
import {reportDateRange,invoiceReport,timeReport} from "@/lib/practiceReporting";
import {FeeAllocationReadiness} from "@/components/reports/FeeAllocationReadiness";
import {ClientWorkValue} from "@/components/reports/ClientWorkValue";
import {WorkspacePageHeader} from "@/components/layout/WorkspacePageHeader";
import {Card,CardContent,CardHeader,CardTitle} from "@/components/ui/card";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Label} from "@/components/ui/label";
import {BarChart3,RefreshCw} from "lucide-react";

const money=(p:number)=>new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"}).format(p/100);
const hours=(m:number)=>String(Math.floor(m/60))+"h "+String(m%60)+"m";
const limit=1000;
function Metric({label,value,detail}:{label:string;value:string;detail?:string}){
  return <Card><CardContent className="space-y-1 p-4"><p className="text-sm text-muted-foreground">{label}</p><p className="break-words text-2xl font-semibold tabular-nums">{value}</p>{detail&&<p className="text-xs text-muted-foreground">{detail}</p>}</CardContent></Card>;
}
export default function ReportsPage(){
  const nav=useWorkspaceNavigation();
  const {tenantId,user}=nav;
  const {selectedClientId,selectedClientName}=useClientContext();
  const today=londonAccountingDate();
  const [from,setFrom]=useState(today.slice(0,7)+"-01");
  const [to,setTo]=useState(today);
  let range:ReturnType<typeof reportDateRange>|null=null;
  try{range=reportDateRange(from,to);}catch{/* Invalid range stops queries. */}
  const allowed=!!tenantId&&!!user&&!nav.loading&&nav.hasWorkspace("/reports");
  const billingAllowed=allowed&&nav.hasWorkspace("/billing");
  const timeAllowed=allowed&&nav.hasWorkspace("/time");
  const scope=[tenantId,user?.id,nav.access.role,selectedClientId,from,to,today];
  const invoices=useQuery({
    queryKey:["practice-report-invoices",...scope,billingAllowed],
    enabled:billingAllowed&&!!range,
    queryFn:async()=>{
      let q=supabase.from("invoices").select("client_id,subtotal,vat_amount,total,amount_paid,status,due_date",{count:"exact"}).eq("tenant_id",tenantId!).gte("issue_date",from).lte("issue_date",to);
      if(selectedClientId)q=q.eq("client_id",selectedClientId);
      const {data,error,count}=await q.limit(limit);
      if(error||!data||count!==data.length)throw new Error("Complete invoice records unavailable. Narrow the reporting range.");
      return {count,rows:data,summary:invoiceReport(data,today)};
    }
  });
  const time=useQuery({
    queryKey:["practice-report-time",...scope,timeAllowed],
    enabled:timeAllowed&&!!range,
    queryFn:async()=>{
      let q=supabase.from("time_entries").select("id,client_id,task_id,date,duration_minutes,is_billable,rate_pence,status",{count:"exact"}).eq("tenant_id",tenantId!).gte("date",from).lte("date",to);
      if(selectedClientId)q=q.eq("client_id",selectedClientId);
      const {data,error,count}=await q.limit(limit);
      if(error||!data||count!==data.length)throw new Error("Complete time records unavailable. Narrow the reporting range.");
      return {count,rows:data,summary:timeReport(data)};
    }
  });
  if(!allowed)return <p role="status">{nav.loading?"Checking reporting access…":"Reports unavailable for this workspace."}</p>;
  const i=billingAllowed&&range&&invoices.isSuccess&&!invoices.isError?invoices.data:null;
  const t=timeAllowed&&range&&time.isSuccess&&!time.isError?time.data:null;
  return <div className="space-y-6">
    <WorkspacePageHeader eyebrow="Practice intelligence" title="Practice performance" description="Review recorded fees, collections and time value without invented profitability or forecasts." icon={BarChart3}/>
    <Card><CardContent className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="font-medium">{selectedClientId?selectedClientName||"Selected client":"Authorised practice records"}</p><p className="text-sm text-muted-foreground">Reporting period · London dates</p></div><Button variant="outline" disabled={!range||invoices.isFetching||time.isFetching} onClick={()=>{if(billingAllowed)void invoices.refetch();if(timeAllowed)void time.refetch();}}><RefreshCw className="mr-2 h-4 w-4"/>Refresh</Button></div>
      <div className="grid gap-3 sm:grid-cols-2"><div><Label htmlFor="report-from">From</Label><Input id="report-from" type="date" value={from} onChange={e=>setFrom(e.target.value)}/></div><div><Label htmlFor="report-to">To</Label><Input id="report-to" type="date" value={to} onChange={e=>setTo(e.target.value)}/></div></div>
      {!range&&<p role="alert" className="text-sm">Choose a valid date range of at most 367 days.</p>}
      <p className="text-xs text-muted-foreground">Up to {limit} authorised records per source. If coverage is incomplete, the relevant totals are withheld. Invoices are selected by issue date; outstanding and recorded receipts reflect their current state, not historical cash movement.</p>
    </CardContent></Card>
    {billingAllowed&&<section className="space-y-3" aria-label="Fees and collections"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Fees and collections</h2><Button asChild variant="outline"><Link to="/billing">Open billing</Link></Button></div>
      {range&&(invoices.isError?<p role="alert">Complete valid invoice records unavailable. Narrow the date range or retry.</p>:invoices.isPending?<p role="status">Loading invoice records…</p>:i&&<>
        <p className="text-sm text-muted-foreground">{i.count} recorded invoice rows checked · {i.summary.issuedCount} issued</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric label="Issued fees excluding VAT" value={money(i.summary.issuedNetPence)}/><Metric label="Issued gross invoices" value={money(i.summary.issuedGrossPence)}/><Metric label="Recorded receipts" value={money(i.summary.recordedPaidPence)} detail="Not independently verified settlement"/><Metric label="Outstanding" value={money(i.summary.outstandingPence)}/></div>
        <Card><CardHeader><CardTitle className="text-base">Overdue balances as of {today}</CardTitle></CardHeader><CardContent className="space-y-3"><p className="text-2xl font-semibold tabular-nums">{money(i.summary.overduePence)}</p>{["1–30 days","31–60 days","61–90 days","Over 90 days"].map((label,index)=><div key={label} className="space-y-1"><div className="flex justify-between gap-2 text-sm"><span>{label}</span><span>{money(i.summary.age[index])}</span></div><div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{width:String(i.summary.overduePence?i.summary.age[index]/i.summary.overduePence*100:0)+"%"}}/></div></div>)}<p className="text-sm text-muted-foreground">Outstanding with missing or invalid due dates: {money(i.summary.unknownDuePence)}</p></CardContent></Card>
      </>)}
    </section>}
    {timeAllowed&&<section className="space-y-3" aria-label="Time and work value"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Time and work value</h2><Button asChild variant="outline"><Link to="/time">Open time recording</Link></Button></div>
      {range&&(time.isError?<p role="alert">Complete valid time records unavailable. Narrow the date range or retry.</p>:time.isPending?<p role="status">Loading time records…</p>:t&&<>
        <p className="text-sm text-muted-foreground">{t.count} recorded time entries checked</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric label="Recorded time" value={hours(t.summary.minutes)}/><Metric label="Billable time" value={hours(t.summary.billableMinutes)}/><Metric label="Rated billable value" value={money(t.summary.recordedValuePence)} detail="Recorded rates; not invoiced revenue"/><Metric label="Unrated billable time" value={hours(t.summary.unratedMinutes)}/></div>
        <p className="text-sm text-muted-foreground">Billable share of recorded time: {t.summary.minutes?Math.round(100*t.summary.billableMinutes/t.summary.minutes):0}%. Not workforce capacity utilisation.</p>
      </>)}
    </section>}
    {range&&billingAllowed&&timeAllowed&&i&&t&&<ClientWorkValue today={today} clientId={selectedClientId||null} invoices={i.rows} entries={t.rows}/>}
    {range&&billingAllowed&&timeAllowed&&t&&<FeeAllocationReadiness key={JSON.stringify(scope)} entries={t.rows} clientId={selectedClientId||null}/>}
    <Card><CardContent className="space-y-2 p-4"><h2 className="font-semibold">Reporting limitations</h2><p className="text-sm text-muted-foreground">Actual profitability requires verified costs, fee allocation and a consistent accounting period. WIP requires allocation and write-off records. Forecasting, fee recovery, capacity and compliance reports need separately validated source coverage. No AI or external provider is used for these totals.</p>{!billingAllowed&&!timeAllowed&&<p className="text-sm">Billing or time workspace permission is needed to see the corresponding report.</p>}</CardContent></Card>
  </div>;
}
