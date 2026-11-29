import {useState} from "react";
import {useMutation,useQuery,useQueryClient} from "@tanstack/react-query";
import {Link} from "react-router-dom";
import {Landmark} from "lucide-react";
import {toast} from "sonner";
import {Badge} from "@/components/ui/badge";
import {Button} from "@/components/ui/button";
import {Card,CardContent,CardDescription,CardHeader,CardTitle} from "@/components/ui/card";
import {Input} from "@/components/ui/input";
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from "@/components/ui/select";
import {supabase} from "@/integrations/supabase/client";
import {useSpecialistClient} from "@/hooks/useSpecialistClient";
import {WorkspacePageHeader} from "@/components/layout/WorkspacePageHeader";
import {CharityFundWorkpaper} from "@/components/accounts/SpecialistWorkpapers";
import {charityStructures,validateCharityStructure,validateSpecialistPeriod} from "@/lib/specialistAccounts";
import {validAccountingDate} from "@/lib/bookkeepingHandoff";

type Scope=ReturnType<typeof useSpecialistClient>;
type Action="profile"|"registration"|"claim"|"return";
function CharityWorkspace({scope}:{scope:Scope}){
  const {tenantId,clientId,scopeKey,mayPrepare,selected}=scope;
  const qc=useQueryClient();
  const key=["charity-workbench",scopeKey];
  const [structure,setStructure]=useState("");
  const [claimRef,setClaimRef]=useState("");
  const [claimStart,setClaimStart]=useState("");
  const [claimEnd,setClaimEnd]=useState("");
  const [yearEnd,setYearEnd]=useState("");
  const [regulator,setRegulator]=useState("");
  const [periodId,setPeriodId]=useState(scope.requestedPeriod?.id??"");
  const [uncertain,setUncertain]=useState(false);
  const period=scope.periodOptions.find(p=>p.id===periodId);
  const records=useQuery({queryKey:key,enabled:scope.allowed&&!!clientId,queryFn:async()=>{
    const [profile,applications,claims,returns]=await Promise.all([
      supabase.from("charity_profiles").select("id,legal_structure,charity_number,registration_status").eq("tenant_id",tenantId!).eq("client_id",clientId).maybeSingle(),
      supabase.from("charity_applications").select("id,application_type,status,external_reference,created_at,charity_profile_id",{count:"exact"}).eq("tenant_id",tenantId!).eq("client_id",clientId).order("created_at",{ascending:false}).limit(200),
      supabase.from("gift_aid_claims").select("id,claim_reference,period_start,period_end,status,charity_profile_id",{count:"exact"}).eq("tenant_id",tenantId!).eq("client_id",clientId).order("period_end",{ascending:false}).limit(200),
      supabase.from("charity_annual_returns").select("id,financial_year_end,submission_method,status,external_reference,charity_profile_id",{count:"exact"}).eq("tenant_id",tenantId!).eq("client_id",clientId).order("financial_year_end",{ascending:false}).limit(200),
    ]);
    if(profile.error)throw profile.error;
    if([applications,claims,returns].some(q=>q.error||q.count==null||q.data?.length!==q.count))throw new Error("Complete charity records unavailable.");
    if([...applications.data,...claims.data,...returns.data].some(row=>row.charity_profile_id!==profile.data?.id))throw new Error("Charity records have inconsistent profile links. Reconcile them before proceeding.");
    return {profile:profile.data,applications:applications.data,claims:claims.data,returns:returns.data};
  }});
  const ready=records.isSuccess&&!records.isError;
  const profile=ready?records.data.profile:null;
  const canWrite=mayPrepare&&selected?.status==="active"&&ready&&!uncertain;
  const create=useMutation({mutationFn:async(action:Action)=>{
    if(!canWrite)throw new Error("Charity preparation unavailable.");
    await scope.confirmWrite();
    let result:{data:unknown;error:unknown};
    if(action==="profile"){
      if(profile)throw new Error("A profile already exists.");
      result=await supabase.from("charity_profiles").insert({tenant_id:tenantId!,client_id:clientId,legal_structure:validateCharityStructure(structure)}).select("id").single();
    }else{
      if(!profile)throw new Error("Create the charity profile first.");
      const fresh=await supabase.from("charity_profiles").select("id").eq("tenant_id",tenantId!).eq("client_id",clientId).eq("id",profile.id).single();
      if(fresh.error||!fresh.data)throw new Error("Charity profile could not be revalidated.");
      if(action==="registration"){
        if(records.data.applications.some(a=>a.application_type==="registration"&&["draft","trustee_review","ready_for_manual_submission"].includes(a.status)))throw new Error("An open registration draft already exists.");
        result=await supabase.from("charity_applications").insert({tenant_id:tenantId!,client_id:clientId,charity_profile_id:profile.id,application_type:"registration"}).select("id").single();
      }else if(action==="claim"){
        validateSpecialistPeriod(claimStart,claimEnd);
        const reference=claimRef.trim();
        if(!reference||reference.length>160||records.data.claims.some(c=>c.claim_reference.toLowerCase()===reference.toLowerCase()))throw new Error("Enter a unique claim reference.");
        result=await supabase.from("gift_aid_claims").insert({tenant_id:tenantId!,client_id:clientId,charity_profile_id:profile.id,claim_reference:reference,period_start:claimStart,period_end:claimEnd}).select("id").single();
      }else{
        if(!validAccountingDate(yearEnd)||!["charity_commission_online","other_regulator"].includes(regulator))throw new Error("Confirm the financial year end and regulator.");
        if(records.data.returns.some(row=>row.financial_year_end===yearEnd))throw new Error("An annual-return record already exists for this year end.");
        result=await supabase.from("charity_annual_returns").insert({tenant_id:tenantId!,client_id:clientId,charity_profile_id:profile.id,financial_year_end:yearEnd,submission_method:regulator}).select("id").single();
      }
    }
    if(result.error||!result.data){setUncertain(true);throw new Error("The draft save could not be confirmed. Reconcile existing records before retrying.");}
  },onSuccess:async()=>{await qc.invalidateQueries({queryKey:key});setClaimRef("");setClaimStart("");setClaimEnd("");setYearEnd("");setRegulator("");toast.success("Preparation record created. Nothing was submitted.");},onError:(error:Error)=>{void qc.invalidateQueries({queryKey:key});toast.error(error.message);}});
  if(records.isError)return <Card><CardContent className="space-y-3 p-4" role="alert"><p>Charity records unavailable. No missing information has been treated as zero.</p><Button variant="outline" onClick={()=>void records.refetch()}>Retry</Button></CardContent></Card>;
  if(!ready)return <p role="status">Loading charity records…</p>;
  const disabled=!canWrite||create.isPending;
  return <div className="space-y-5">
    {uncertain&&<p role="alert" className="rounded border p-3 text-sm">Save was not confirmed. Check the recorded history, then reopen the client workspace before retrying.</p>}
    <div className="grid gap-4 lg:grid-cols-3">
      <Card><CardHeader><CardTitle className="text-base">Charity profile</CardTitle><CardDescription>Record the actual legal structure; no registration is inferred.</CardDescription></CardHeader><CardContent className="space-y-3">{profile?<><p className="text-sm">{charityStructures.find(([id])=>id===profile.legal_structure)?.[1]??profile.legal_structure}</p><p className="text-sm">Charity number: {profile.charity_number||"Not recorded"}</p><Badge variant="outline">Recorded: {profile.registration_status.replace(/_/g," ")}</Badge><Button className="w-full" variant="outline" disabled={disabled||records.data.applications.some(a=>a.application_type==="registration"&&["draft","trustee_review","ready_for_manual_submission"].includes(a.status))} onClick={()=>create.mutate("registration")}>New registration draft</Button></>:<><Select value={structure} onValueChange={setStructure} disabled={disabled}><SelectTrigger><SelectValue placeholder="Confirm legal structure"/></SelectTrigger><SelectContent>{charityStructures.map(([id,label])=><SelectItem key={id} value={id}>{label}</SelectItem>)}</SelectContent></Select><Button className="w-full" disabled={disabled||!structure} onClick={()=>create.mutate("profile")}>Create profile</Button></>}</CardContent></Card>
      <Card><CardHeader><CardTitle className="text-base">Gift Aid preparation</CardTitle><CardDescription>Enter the actual claim period. No eligibility or reclaim amount is assumed.</CardDescription></CardHeader><CardContent className="space-y-3"><label className="space-y-1 text-sm">Claim reference<Input value={claimRef} maxLength={160} onChange={e=>setClaimRef(e.target.value)}/></label><label className="space-y-1 text-sm">Start<Input type="date" value={claimStart} onChange={e=>setClaimStart(e.target.value)}/></label><label className="space-y-1 text-sm">End<Input type="date" value={claimEnd} onChange={e=>setClaimEnd(e.target.value)}/></label><Button className="w-full" disabled={disabled||!profile||!claimRef.trim()||!claimStart||!claimEnd} onClick={()=>create.mutate("claim")}>Create claim draft</Button></CardContent></Card>
      <Card><CardHeader><CardTitle className="text-base">Annual return preparation</CardTitle><CardDescription>Confirm the period end and intended regulator.</CardDescription></CardHeader><CardContent className="space-y-3"><label className="space-y-1 text-sm">Financial year end<Input type="date" value={yearEnd} onChange={e=>setYearEnd(e.target.value)}/></label><Select value={regulator} onValueChange={setRegulator}><SelectTrigger><SelectValue placeholder="Confirm regulator"/></SelectTrigger><SelectContent><SelectItem value="charity_commission_online">Charity Commission online</SelectItem><SelectItem value="other_regulator">Other regulator — specialist review</SelectItem></SelectContent></Select><Button className="w-full" disabled={disabled||!profile||!yearEnd||!regulator} onClick={()=>create.mutate("return")}>Create return draft</Button></CardContent></Card>
    </div>
    <Card className="workspace-panel"><CardHeader><CardTitle className="text-base">Recorded preparation history</CardTitle><CardDescription>Statuses are stored records, not independent proof of regulatory acceptance.</CardDescription></CardHeader><CardContent className="space-y-3">
      {([["Registration",records.data.applications.map(a=>({id:a.id,title:a.application_type,dates:a.created_at.slice(0,10),status:a.status}))],["Gift Aid",records.data.claims.map(c=>({id:c.id,title:c.claim_reference,dates:c.period_start+" to "+c.period_end,status:c.status}))],["Annual returns",records.data.returns.map(a=>({id:a.id,title:a.submission_method.replace(/_/g," "),dates:a.financial_year_end,status:a.status}))]] as const).map(([label,rows])=><div key={label} className="space-y-2"><h3 className="text-sm font-medium">{label} ({rows.length})</h3>{!rows.length?<p className="text-xs text-muted-foreground">No visible records.</p>:rows.map(row=><div key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm"><div><p className="font-medium break-all">{row.title}</p><p className="text-xs text-muted-foreground">{row.dates}</p></div><Badge variant="outline">{row.status.replace(/_/g," ")}</Badge></div>)}</div>)}
    </CardContent></Card>
    <Card><CardHeader><CardTitle className="text-base">Accounting period and source evidence</CardTitle></CardHeader><CardContent className="space-y-3">{scope.periods.isError?<div role="alert">Accounting periods unavailable. <Button variant="outline" onClick={()=>void scope.periods.refetch()}>Retry</Button></div>:<Select value={periodId} onValueChange={setPeriodId}><SelectTrigger><SelectValue placeholder="Choose an existing accounting period"/></SelectTrigger><SelectContent>{scope.periodOptions.map(p=><SelectItem key={p.id} value={p.id}>{p.period_start} to {p.period_end} · {p.status}</SelectItem>)}</SelectContent></Select>}<div className="flex flex-wrap gap-2"><Button asChild variant="outline"><Link to={"/accounts?client="+encodeURIComponent(clientId)}>Accounting periods</Link></Button><Button asChild variant="outline"><Link to={"/review-centre?client="+encodeURIComponent(clientId)}>Review evidence</Link></Button></div></CardContent></Card>
    {period&&<CharityFundWorkpaper key={period.id} period={period}/>}
  </div>;
}
export default function CharitiesWorkbench(){
  const scope=useSpecialistClient("charity");
  if(!scope.allowed)return <p role="status">{scope.loading?"Checking accounts access…":"Charity workspace access unavailable."}</p>;
  return <div className="space-y-5"><WorkspacePageHeader eyebrow="Specialist accounts" title="Charities" icon={Landmark} description="Charity profiles, Gift Aid and annual-return draft records, fund movement reconciliation and evidence handoff." actions={<Select value={scope.clientId} onValueChange={scope.chooseClient}><SelectTrigger className="w-full lg:w-80"><SelectValue placeholder="Select charity client"/></SelectTrigger><SelectContent>{scope.options.map(c=><SelectItem key={c.id} value={c.id}>{c.legal_name}</SelectItem>)}</SelectContent></Select>}/>
  <p className="rounded-lg border p-3 text-sm">Preparation only. No automatic claim transmission, statutory accounts approval or Charity Commission filing.</p>
  {scope.clients.isError?<div role="alert">Client list unavailable. <Button variant="outline" onClick={()=>void scope.clients.refetch()}>Retry</Button></div>:scope.clients.isLoading?<p role="status">Loading clients…</p>:scope.clientId?<CharityWorkspace key={scope.scopeKey+":"+(scope.requestedPeriod?.id??"")} scope={scope}/>:<Card><CardContent className="p-6 text-sm">Choose an authorised charity client to begin. No client is selected automatically.</CardContent></Card>}</div>;
}
