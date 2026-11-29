import {useState} from "react";
import {useMutation,useQuery,useQueryClient} from "@tanstack/react-query";
import {Link} from "react-router-dom";
import {Users} from "lucide-react";
import {toast} from "sonner";
import {Badge} from "@/components/ui/badge";
import {Button} from "@/components/ui/button";
import {Card,CardContent,CardHeader,CardTitle,CardDescription} from "@/components/ui/card";
import {Input} from "@/components/ui/input";
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from "@/components/ui/select";
import {supabase} from "@/integrations/supabase/client";
import {useSpecialistClient} from "@/hooks/useSpecialistClient";
import {WorkspacePageHeader} from "@/components/layout/WorkspacePageHeader";
import {PartnershipAllocationWorkpaper} from "@/components/accounts/SpecialistWorkpapers";
import {validatePartnershipTaxYear,validateSpecialistPeriod} from "@/lib/specialistAccounts";
import {validAccountingDate} from "@/lib/bookkeepingHandoff";

type Scope=ReturnType<typeof useSpecialistClient>;
type Action="profile"|"partner"|"return"|"llp_review";
function PartnerWorkspace({scope}:{scope:Scope}){
  const {tenantId,clientId,scopeKey,selected,mayPrepare}=scope;
  const qc=useQueryClient();
  const key=["partnership-workbench",scopeKey];
  const [taxYear,setTaxYear]=useState("");
  const [periodId,setPeriodId]=useState(scope.requestedPeriod?.id??"");
  const [name,setName]=useState("");
  const [type,setType]=useState("");
  const [joined,setJoined]=useState("");
  const [left,setLeft]=useState("");
  const [profit,setProfit]=useState("");
  const [loss,setLoss]=useState("");
  const [uncertain,setUncertain]=useState(false);
  const period=scope.periodOptions.find(p=>p.id===periodId);
  const records=useQuery({queryKey:key,enabled:scope.allowed&&!!clientId,queryFn:async()=>{
    const [profile,partners,returns,reviews]=await Promise.all([
      supabase.from("partnership_profiles").select("id,partnership_type,accounting_date,companies_house_number").eq("tenant_id",tenantId!).eq("client_id",clientId).maybeSingle(),
      supabase.from("partners").select("id,display_name,partner_type,joined_at,left_at,profit_share_percent,loss_share_percent,partnership_profile_id",{count:"exact"}).eq("tenant_id",tenantId!).eq("client_id",clientId).order("display_name").limit(200),
      supabase.from("partnership_returns").select("id,tax_year,status,accounts_period_id,partnership_profile_id",{count:"exact"}).eq("tenant_id",tenantId!).eq("client_id",clientId).order("tax_year",{ascending:false}).limit(200),
      supabase.from("llp_accounts_reviews").select("id,accounts_period_id,status",{count:"exact"}).eq("tenant_id",tenantId!).eq("client_id",clientId).limit(200),
    ]);
    if(profile.error)throw profile.error;
    if([partners,returns,reviews].some(q=>q.error||q.count==null||q.data?.length!==q.count))throw new Error("Complete partnership records unavailable.");
    if([...partners.data,...returns.data].some(row=>row.partnership_profile_id!==profile.data?.id)||profile.data&&profile.data.partnership_type!==selected?.entity_type)throw new Error("Inconsistent partnership profile links. Reconcile existing records first.");
    return {profile:profile.data,partners:partners.data,returns:returns.data,reviews:reviews.data};
  }});
  const ready=records.isSuccess&&!records.isError;
  const profile=ready?records.data.profile:null;
  const canWrite=mayPrepare&&selected?.status==="active"&&ready&&!uncertain;
  const create=useMutation({mutationFn:async(action:Action)=>{
    if(!canWrite)throw new Error("Partnership preparation unavailable.");
    await scope.confirmWrite();
    let result:{data:unknown;error:unknown};
    if(action==="profile"){
      if(profile||!["partnership","llp"].includes(selected?.entity_type??""))throw new Error("Select an entity without an existing profile.");
      result=await supabase.from("partnership_profiles").insert({tenant_id:tenantId!,client_id:clientId,partnership_type:selected!.entity_type}).select("id").single();
    }else{
      if(!profile)throw new Error("Create the entity profile first.");
      const fresh=await supabase.from("partnership_profiles").select("id").eq("tenant_id",tenantId!).eq("client_id",clientId).eq("id",profile.id).eq("partnership_type",selected!.entity_type).single();
      if(fresh.error||!fresh.data)throw new Error("Partnership profile could not be revalidated.");
      if(action==="partner"){
        if(!name.trim()||name.trim().length>160||!["individual","company","trust","other"].includes(type)||!validAccountingDate(joined))throw new Error("Confirm the partner name, type and joining date.");
        if(left)validateSpecialistPeriod(joined,left);
        const share=(value:string)=>{
          if(!/^\d{1,3}(\.\d{1,4})?$/.test(value.trim())||Number(value)>100)throw new Error("Enter a confirmed percentage from 0 to 100, up to four decimal places.");
          return Number(value);
        };
        if(records.data.partners.some(p=>p.display_name.trim().toLowerCase()===name.trim().toLowerCase()&&p.joined_at===joined))throw new Error("A matching partner record already exists.");
        result=await supabase.from("partners").insert({tenant_id:tenantId!,client_id:clientId,partnership_profile_id:profile.id,display_name:name.trim(),partner_type:type,joined_at:joined,left_at:left||null,profit_share_percent:share(profit),loss_share_percent:share(loss)}).select("id").single();
      }else{
        if(!period||!scope.periods.isSuccess||scope.periods.isError)throw new Error("Choose an authorised existing accounting period.");
        const freshPeriod=await supabase.from("accounts_periods").select("id").eq("tenant_id",tenantId!).eq("client_id",clientId).eq("id",period.id).single();
        if(freshPeriod.error||!freshPeriod.data)throw new Error("Accounting period could not be revalidated.");
        if(action==="llp_review"){
          if(selected?.entity_type!=="llp"||records.data.reviews.some(r=>r.accounts_period_id===period.id))throw new Error("Choose an LLP period without an existing review.");
          result=await supabase.from("llp_accounts_reviews").insert({tenant_id:tenantId!,client_id:clientId,accounts_period_id:period.id}).select("id").single();
        }else{
          const year=validatePartnershipTaxYear(taxYear);
          if(records.data.returns.some(r=>r.tax_year===year))throw new Error("A return record already exists for this tax year.");
          result=await supabase.from("partnership_returns").insert({tenant_id:tenantId!,client_id:clientId,partnership_profile_id:profile.id,tax_year:year,accounts_period_id:period.id}).select("id").single();
        }
      }
    }
    if(result.error||!result.data){setUncertain(true);throw new Error("Draft save could not be confirmed. Reconcile existing records before retrying.");}
  },onSuccess:async()=>{await qc.invalidateQueries({queryKey:key});setName("");setType("");setJoined("");setLeft("");setProfit("");setLoss("");setTaxYear("");toast.success("Preparation record created. Nothing was submitted.");},onError:(error:Error)=>{void qc.invalidateQueries({queryKey:key});toast.error(error.message);}});
  if(records.isError)return <Card><CardContent className="space-y-3 p-4" role="alert">Partnership records unavailable. <Button variant="outline" onClick={()=>void records.refetch()}>Retry</Button></CardContent></Card>;
  if(!ready)return <p role="status">Loading partnership records…</p>;
  const disabled=!canWrite||create.isPending;
  return <div className="space-y-5">
    {uncertain&&<p role="alert" className="rounded border p-3 text-sm">Save was not confirmed. Check existing records and reopen the client workspace before retrying.</p>}
    <Card><CardHeader><CardTitle className="text-base">Entity profile</CardTitle><CardDescription>Actual client type: {selected?.entity_type.toUpperCase()}.</CardDescription></CardHeader><CardContent className="space-y-2">{profile?<p className="text-sm">Profile recorded. Accounting date: {profile.accounting_date||"Not recorded"} · Company number: {profile.companies_house_number||"Not recorded"}</p>:<Button disabled={disabled} onClick={()=>create.mutate("profile")}>Create entity profile</Button>}</CardContent></Card>
    <Card className="workspace-panel"><CardHeader><CardTitle className="text-base">Partner roster</CardTitle><CardDescription>Recorded profit and loss ratios are distinct. Confirm membership and agreement for the accounting period.</CardDescription></CardHeader><CardContent className="space-y-4">
      {records.data.partners.length?<div className="overflow-x-auto"><table className="min-w-[34rem] w-full text-sm"><thead><tr className="border-b text-left">{["Partner","Type","Joined","Left","Profit %","Loss %"].map(t=><th key={t} className="p-2">{t}</th>)}</tr></thead><tbody>{records.data.partners.map(p=><tr className="border-b" key={p.id}><td className="p-2">{p.display_name}</td><td className="p-2">{p.partner_type}</td><td className="p-2">{p.joined_at||"Unknown"}</td><td className="p-2">{p.left_at||"—"}</td><td className="p-2">{p.profit_share_percent??"—"}</td><td className="p-2">{p.loss_share_percent??"—"}</td></tr>)}</tbody></table></div>:<p className="text-sm text-muted-foreground">No partner records visible.</p>}
      {profile&&mayPrepare&&<details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">Record a new partner</summary><div className="mt-3 grid gap-3 sm:grid-cols-2"><label className="space-y-1 text-sm">Display name<Input value={name} onChange={e=>setName(e.target.value)}/></label><div className="space-y-1"><label className="text-sm">Partner type</label><Select value={type} onValueChange={setType}><SelectTrigger><SelectValue placeholder="Choose partner type"/></SelectTrigger><SelectContent>{["individual","company","trust","other"].map(t=><SelectItem value={t} key={t}>{t}</SelectItem>)}</SelectContent></Select></div><label className="space-y-1 text-sm">Joined<Input type="date" value={joined} onChange={e=>setJoined(e.target.value)}/></label><label className="space-y-1 text-sm">Left (if applicable)<Input type="date" value={left} onChange={e=>setLeft(e.target.value)}/></label><label className="space-y-1 text-sm">Agreed profit share %<Input inputMode="decimal" value={profit} onChange={e=>setProfit(e.target.value)}/></label><label className="space-y-1 text-sm">Agreed loss share %<Input inputMode="decimal" value={loss} onChange={e=>setLoss(e.target.value)}/></label></div><Button className="mt-3" disabled={disabled||!name.trim()||!type||!joined||profit===""||loss===""} onClick={()=>create.mutate("partner")}>Record partner</Button><p className="mt-2 text-xs text-muted-foreground">Use confirmed agreement data only. Editing historic ratios and removing partners requires a separate controlled correction process.</p></details>}
    </CardContent></Card>
    <Card><CardHeader><CardTitle className="text-base">Accounting period and return drafts</CardTitle><CardDescription>Choose an existing financial period and confirm the tax year separately.</CardDescription></CardHeader><CardContent className="space-y-3">{scope.periods.isError?<div role="alert">Periods unavailable. <Button variant="outline" onClick={()=>void scope.periods.refetch()}>Retry</Button></div>:<Select value={periodId} onValueChange={setPeriodId}><SelectTrigger><SelectValue placeholder="Choose accounting period"/></SelectTrigger><SelectContent>{scope.periodOptions.map(p=><SelectItem key={p.id} value={p.id}>{p.period_start} to {p.period_end} · {p.status}</SelectItem>)}</SelectContent></Select>}
    <div className="flex flex-wrap items-end gap-2"><label className="space-y-1 text-sm">Tax year (YYYY-YY)<Input value={taxYear} onChange={e=>setTaxYear(e.target.value)} placeholder="2025-26" maxLength={7}/></label><Button disabled={disabled||!profile||!period||!taxYear} onClick={()=>create.mutate("return")}>Create SA800 draft</Button>{selected?.entity_type==="llp"&&<Button variant="outline" disabled={disabled||!profile||!period} onClick={()=>create.mutate("llp_review")}>Create LLP accounts review draft</Button>}</div>
    <div className="flex flex-wrap gap-2"><Button asChild variant="outline"><Link to={"/accounts?client="+encodeURIComponent(clientId)}>Accounting periods</Link></Button><Button asChild variant="outline"><Link to={"/review-centre?client="+encodeURIComponent(clientId)}>Review evidence</Link></Button></div></CardContent></Card>
    {period&&<PartnershipAllocationWorkpaper key={period.id+":"+JSON.stringify(records.data.partners)} period={period} partners={records.data.partners}/>}
    <Card><CardHeader><CardTitle className="text-base">Recorded return and LLP review history</CardTitle><CardDescription>Recorded statuses do not establish filing acceptance.</CardDescription></CardHeader><CardContent className="space-y-2">{!records.data.returns.length&&!records.data.reviews.length&&<p className="text-sm text-muted-foreground">No visible records.</p>}{records.data.returns.map(row=><div key={row.id} className="flex flex-wrap justify-between gap-2 rounded-lg border p-3 text-sm"><span>SA800 · {row.tax_year}</span><Badge variant="outline">{row.status.replace(/_/g," ")}</Badge></div>)}{records.data.reviews.map(row=><div key={row.id} className="flex flex-wrap justify-between gap-2 rounded-lg border p-3 text-sm"><span>LLP accounts review · {scope.periodOptions.find(p=>p.id===row.accounts_period_id)?.period_end??"Period not visible"}</span><Badge variant="outline">{row.status.replace(/_/g," ")}</Badge></div>)}</CardContent></Card>
  </div>;
}
export default function PartnershipsWorkbench(){
  const scope=useSpecialistClient("partnership");
  if(!scope.allowed)return <p role="status">{scope.loading?"Checking accounts access…":"Partnership workspace access unavailable."}</p>;
  return <div className="space-y-5"><WorkspacePageHeader eyebrow="Specialist accounts" title="Partnerships & LLPs" icon={Users} description="Entity profiles, partner records, allocation workpapers, SA800 and LLP accounts preparation." actions={<Select value={scope.clientId} onValueChange={scope.chooseClient}><SelectTrigger className="w-full lg:w-80"><SelectValue placeholder="Select partnership or LLP"/></SelectTrigger><SelectContent>{scope.options.map(c=><SelectItem key={c.id} value={c.id}>{c.legal_name} · {c.entity_type.toUpperCase()}</SelectItem>)}</SelectContent></Select>}/>
    <p className="rounded-lg border p-3 text-sm">Preparation only. No statutory returns, partner tax liabilities or Companies House submissions are generated or filed.</p>
    {scope.clients.isError?<div role="alert">Client list unavailable. <Button variant="outline" onClick={()=>void scope.clients.refetch()}>Retry</Button></div>:scope.clients.isLoading?<p role="status">Loading clients…</p>:scope.clientId?<PartnerWorkspace key={scope.scopeKey+":"+(scope.requestedPeriod?.id??"")} scope={scope}/>:<Card><CardContent className="p-6 text-sm">Choose an authorised partnership or LLP client to begin. No client is selected automatically.</CardContent></Card>}</div>;
}
