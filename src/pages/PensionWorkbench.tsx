import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useWorkspaceNavigation } from "@/hooks/useWorkspaceNavigation";
import { useClientContext } from "@/contexts/ClientContext";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PiggyBank, RefreshCw } from "lucide-react";
import { WorkspacePageHeader } from "@/components/layout/WorkspacePageHeader";

const money=(value:unknown)=>typeof value==="number"&&Number.isSafeInteger(value)?new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"}).format(value/100):"—";
const percent=(value:unknown)=>typeof value==="number"&&Number.isFinite(value)?value+"%":"—";
const tabs=["Schemes","Enrolments","Contributions"] as const;
type Tab=typeof tabs[number];

export default function PensionWorkbench(){
  const nav=useWorkspaceNavigation();
  const {selectedClientId,selectedClientName}=useClientContext();
  const {tenantId,user}=nav;
  const allowed=!!tenantId&&!!user&&!nav.loading&&nav.hasWorkspace("/pensions");
  const [tab,setTab]=useState<Tab>("Schemes");
  const scope=[tenantId,user?.id,nav.access.role,selectedClientId,allowed];
  const schemes=useQuery({
    queryKey:["pension-schemes",...scope],enabled:allowed,
    queryFn:async()=>{
      let q=supabase.from("pension_schemes").select("id,provider,scheme_reference,contribution_employee_pct,contribution_employer_pct,staging_date,status,clients(legal_name)",{count:"exact"}).eq("tenant_id",tenantId!);
      if(selectedClientId)q=q.eq("client_id",selectedClientId);
      const {data,error,count}=await q.order("created_at",{ascending:false});
      if(error)throw error;
      if(!data||count!==data.length)throw new Error("Incomplete scheme records");
      return data;
    }
  });
  const enrolments=useQuery({
    queryKey:["pension-enrolments",...scope],enabled:allowed,
    queryFn:async()=>{
      let q=supabase.from("pension_enrolments").select("id,employee_id,enrolment_type,employee_contribution_pct,employer_contribution_pct,status,pension_schemes!inner(provider,clients(legal_name))",{count:"exact"}).eq("tenant_id",tenantId!).eq("pension_schemes.tenant_id",tenantId!);
      if(selectedClientId)q=q.eq("pension_schemes.client_id",selectedClientId);
      const {data,error,count}=await q.order("created_at",{ascending:false});
      if(error)throw error;
      if(!data||count!==data.length)throw new Error("Incomplete enrolment records");
      return data;
    }
  });
  const contributions=useQuery({
    queryKey:["pension-contributions",...scope],enabled:allowed,
    queryFn:async()=>{
      let q=supabase.from("pension_contributions").select("id,period,qualifying_earnings_pence,employee_contribution_pence,employer_contribution_pence,total_contribution_pence,status,pension_schemes!inner(provider,clients(legal_name))",{count:"exact"}).eq("tenant_id",tenantId!).eq("pension_schemes.tenant_id",tenantId!);
      if(selectedClientId)q=q.eq("pension_schemes.client_id",selectedClientId);
      const {data,error,count}=await q.order("created_at",{ascending:false}).limit(50);
      if(error)throw error;
      if(!data||count==null)throw new Error("Contribution coverage unknown");
      return {rows:data,count};
    }
  });
  if(nav.loading)return <p role="status">Checking pension access…</p>;
  if(!allowed)return <p role="alert">Pension workspace access unavailable.</p>;
  const schemeRows=schemes.isError?undefined:schemes.data;
  const enrolmentRows=enrolments.isError?undefined:enrolments.data;
  const contributionData=contributions.isError?undefined:contributions.data;
  const contributionRows=contributionData?.rows;
  const total=contributionRows?.every(r=>Number.isSafeInteger(r.total_contribution_pence))?contributionRows.reduce((sum,r)=>sum+r.total_contribution_pence,0):undefined;
  const failed=schemes.isError||enrolments.isError||contributions.isError;
  const pending=schemes.isPending||enrolments.isPending||contributions.isPending;
  const refresh=()=>{void schemes.refetch();void enrolments.refetch();void contributions.refetch();};
  const selected=tab==="Schemes"?schemeRows:tab==="Enrolments"?enrolmentRows:contributionRows;
  return <div className="space-y-6">
    <WorkspacePageHeader eyebrow="Payroll compliance" title="Pension records" icon={PiggyBank} description="Review recorded workplace pension schemes, enrolments and contributions."/>
    <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted-foreground">{selectedClientName?"Client: "+selectedClientName:"All authorised clients"}</p><Button variant="outline" className="min-h-11" disabled={schemes.isFetching||enrolments.isFetching||contributions.isFetching} onClick={refresh}><RefreshCw aria-hidden="true" className="mr-2 h-4 w-4"/>Refresh records</Button></div>
    <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">Read-only pension review. This workspace does not assess auto-enrolment, create schemes, transmit contributions or verify provider acceptance or payment. {nav.hasWorkspace("/payroll")&&<Link to="/payroll" className="font-medium underline">Open payroll workbench</Link>}</p>
    {failed&&<p role="alert" className="text-destructive">Some pension records could not be loaded completely. Refresh before relying on the figures.</p>}
    {pending&&<p role="status">Loading pension records…</p>}
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[
      ["Schemes",schemeRows?.length??"—"],
      ["Active enrolments",enrolmentRows?.filter(e=>e.status==="enrolled").length??"—"],
      ["Opt-outs",enrolmentRows?.filter(e=>e.status==="opted_out").length??"—"],
      ["Loaded contributions",money(total)]
    ].map(([label,value])=><div key={label} className="min-w-0 rounded-xl border bg-card p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-2 break-words text-xl font-semibold tabular-nums">{value}</p></div>)}</div>
    <section aria-label="Pension records" className="rounded-xl border bg-card">
      <div className="flex flex-wrap gap-2 border-b p-3" aria-label="Record category">{tabs.map(item=><Button key={item} variant={tab===item?"secondary":"ghost"} aria-pressed={tab===item} className="min-h-11" onClick={()=>setTab(item)}>{item}</Button>)}</div>
      <div className="space-y-3 p-4">
        {tab==="Contributions"&&contributionData&&<p className="text-xs text-muted-foreground">Showing {contributionData.rows.length} of {contributionData.count} recorded contributions. Loaded total is not a liability or payment total.</p>}
        {!selected?<p className="text-sm text-muted-foreground">Records unavailable.</p>:selected.length===0?<p className="py-8 text-center text-sm text-muted-foreground">No records returned for this scope.</p>:null}
        {tab==="Schemes"&&schemeRows?.map(row=><Record key={row.id} title={row.provider} subtitle={row.clients?.legal_name} status={row.status} fields={[["Reference",row.scheme_reference||"—"],["Employee rate",percent(row.contribution_employee_pct)],["Employer rate",percent(row.contribution_employer_pct)],["Staging date",row.staging_date||"—"]]}/>)}
        {tab==="Enrolments"&&enrolmentRows?.map(row=><Record key={row.id} title={"Employee "+(row.employee_id?.slice(0,8)??"—")} subtitle={row.pension_schemes?.provider} status={row.status} fields={[["Client",row.pension_schemes?.clients?.legal_name||"—"],["Enrolment type",row.enrolment_type],["Employee rate",percent(row.employee_contribution_pct)],["Employer rate",percent(row.employer_contribution_pct)]]}/>)}
        {tab==="Contributions"&&contributionRows?.map(row=><Record key={row.id} title={row.period} subtitle={row.pension_schemes?.provider} status={row.status} fields={[["Client",row.pension_schemes?.clients?.legal_name||"—"],["Qualifying earnings",money(row.qualifying_earnings_pence)],["Employee",money(row.employee_contribution_pence)],["Employer",money(row.employer_contribution_pence)],["Recorded total",money(row.total_contribution_pence)]]}/>)}
      </div>
    </section>
  </div>;
}
function Record({title,subtitle,status,fields}:{title:string|null;subtitle?:string|null;status:string;fields:Array<[string,string|null]>}){
  return <article className="rounded-lg border p-4"><div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><h2 className="break-words font-semibold">{title||"Unnamed record"}</h2>{subtitle&&<p className="text-sm text-muted-foreground">{subtitle}</p>}</div><Badge variant="outline">Recorded: {status.replace(/_/g," ")}</Badge></div><dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">{fields.map(([label,value])=><div key={label} className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words text-sm tabular-nums">{value??"—"}</dd></div>)}</dl></article>;
}
