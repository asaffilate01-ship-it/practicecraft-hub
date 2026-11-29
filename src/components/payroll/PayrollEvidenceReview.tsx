import { useEffect, useRef, useState } from "react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Download, FileCheck2 } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { usePermissions } from "@/hooks/usePermissions";
import { parsePayrollEvidence, comparePayrollEvidence, payrollEvidenceHeader, MAX_PAYROLL_EVIDENCE_BYTES, type StoredPayrollRow } from "@/lib/payrollEvidence";

type Props = { run:{id:string;pay_date:string;employer_id:string;tenant_id:string}; slips:StoredPayrollRow[] };
const fmt = (pence:number|undefined) => Number.isSafeInteger(pence) ? new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"}).format(pence!/100) : "—";
const labels = {missing_stored:"Not recorded in this run",missing_evidence:"Not in evidence file",duplicate_stored:"Repeated stored employee",invalid_stored:"Invalid or missing stored record",different_amount:"Amount differs"};

export function PayrollEvidenceReview({run,slips}:Props) {
  const {user}=useAuth();
  const {tenantId,userKind,loading,can}=usePermissions();
  const allowed=!!user && !!tenantId && tenantId===run.tenant_id && !loading && userKind==="staff" && can("payroll","view");
  const roster=useQuery({
    queryKey:["payroll-evidence-roster",tenantId,user?.id,run.employer_id,allowed],
    enabled:allowed,
    queryFn:async()=>{
      const result=await supabase.from("payroll_employees").select("id,first_name,last_name,payroll_id",{count:"exact"})
        .eq("tenant_id",tenantId!).eq("employer_id",run.employer_id).order("last_name").limit(1000);
      if(result.error||result.count==null||result.data.length!==result.count)throw new Error("Complete authorised employer roster unavailable.");
      return result.data;
    },
  });
  const [source,setSource]=useState<{name:string;csv:string}|null>(null);
  const [fileError,setFileError]=useState("");
  const [reading,setReading]=useState(false);
  const sequence=useRef(0);
  const fileRef=useRef<HTMLInputElement>(null);
  const scope=allowed ? [tenantId,user?.id,run.id,run.pay_date,run.employer_id].join(":") : "";
  useEffect(()=>{
    sequence.current++;
    setSource(null);setFileError("");setReading(false);
    if(fileRef.current)fileRef.current.value="";
    return ()=>{sequence.current++;};
  },[scope]);

  const ready=allowed&&roster.isSuccess&&!roster.isError;
  const employeeIds=new Set(ready?roster.data.map(e=>e.id):[]);
  let comparison:ReturnType<typeof comparePayrollEvidence>|undefined;
  let error=fileError;
  if(ready&&source&&!reading)try{
    const rows=parsePayrollEvidence(source.csv,run,employeeIds);
    comparison=comparePayrollEvidence(rows,slips,employeeIds);
  }catch(e){error=e instanceof Error?e.message:"Evidence validation failed";}
  const clear=()=>{sequence.current++;setSource(null);setFileError("");setReading(false);if(fileRef.current)fileRef.current.value="";};
  const selectFile=async(file:File|undefined)=>{
    clear();
    if(!file||!ready)return;
    if(!file.name.toLowerCase().endsWith(".csv")||file.size<1||file.size>MAX_PAYROLL_EVIDENCE_BYTES){setFileError("Choose a CSV file between 1 byte and 1 MB.");return;}
    const current=++sequence.current;
    setReading(true);
    try{const csv=await file.text();if(sequence.current===current)setSource({name:file.name,csv});}
    catch{if(sequence.current===current)setFileError("Could not read the evidence file.");}
    finally{if(sequence.current===current)setReading(false);}
  };
  const downloadTemplate=()=>{
    if(!ready)return;
    const url=URL.createObjectURL(new Blob([payrollEvidenceHeader+"\r\n"],{type:"text/csv;charset=utf-8"}));
    const link=document.createElement("a");
    link.href=url;link.download="taxlounge-payroll-evidence-template.csv";link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  if(!allowed)return null;
  const name=(id:string)=>{
    const e=roster.data?.find(row=>row.id===id);
    return e?[e.first_name,e.last_name].filter(Boolean).join(" "):"Unresolved employee";
  };
  return <Card className="workspace-panel"><CardHeader><div className="flex flex-wrap items-start justify-between gap-2"><div><CardTitle className="text-base flex gap-2 items-center"><FileCheck2 className="h-4 w-4"/> External payroll evidence reconciliation</CardTitle><CardDescription>Compare an independently calculated payroll export with the recorded figures for this exact pay run.</CardDescription></div><Badge variant="outline">Local comparison only</Badge></div></CardHeader><CardContent className="space-y-4">
    <p className="text-sm">This workpaper reads your file in this browser. It does not upload payroll data, create payslips, change run totals, approve payroll or release payments. An exact match is evidence of agreement, not proof of statutory accuracy or complete employee coverage.</p>
    {roster.isError?<div role="alert" className="rounded-lg border p-3 text-sm">Employer roster unavailable. <Button variant="outline" onClick={()=>void roster.refetch()}>Retry</Button></div>:!ready?<p role="status" className="text-sm">Loading authorised employer roster…</p>:<>
    <div className="grid gap-2 rounded-lg border p-3 text-sm sm:grid-cols-2"><div><p className="text-xs text-muted-foreground">Run ID</p><code className="break-all text-xs">{run.id}</code></div><div><p className="text-xs text-muted-foreground">Payment date</p><span className="font-medium">{run.pay_date}</span></div></div>
    <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={downloadTemplate}><Download className="mr-2 h-4 w-4"/>Download blank template</Button><Button variant="ghost" onClick={clear} disabled={!source&&!error&&!reading}>Clear file</Button></div>
    <details className="rounded-lg border p-3"><summary className="cursor-pointer font-medium text-sm">Employee ID mapping ({roster.data.length})</summary><p className="mt-2 text-xs text-muted-foreground">Map the independent payroll export to the employee IDs below. Include only employees in this payment run, using the run ID and payment date shown above.</p><div className="mt-2 max-h-64 overflow-auto space-y-2">{roster.data.map(e=><div className="border-b pb-2 text-xs" key={e.id}><p className="font-medium">{e.first_name} {e.last_name}{e.payroll_id?" · "+e.payroll_id:""}</p><code className="break-all">{e.id}</code></div>)}</div></details>
    <div className="space-y-2"><Label htmlFor="payroll-evidence-csv">Independent payroll CSV (integer pence)</Label><Input ref={fileRef} id="payroll-evidence-csv" type="file" accept=".csv,text/csv" onChange={e=>void selectFile(e.target.files?.[0])}/><p className="text-xs text-muted-foreground">Exact template columns, 1–1,000 rows, up to 1 MB. Use negative PAYE for a refund, otherwise non-negative whole pence. Do not include bank details or NI numbers.</p></div>
    {reading&&<p role="status" className="text-sm">Reading evidence…</p>}
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    {comparison&&source&&<div className="space-y-3" role="region" aria-label="Payroll evidence results">
      <div className="flex flex-wrap justify-between gap-2"><p className="break-all text-sm font-medium">{source.name}</p><Badge variant={comparison.agrees?"secondary":"destructive"}>{comparison.agrees?"Recorded amounts match":"Reconciliation required"}</Badge></div>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">{[["Matching employees",String(comparison.matched)],["Discrepancies",String(comparison.differences.length)],["Evidence gross",fmt(comparison.totals.gross_pence)],["Evidence net",fmt(comparison.totals.net_pence)]].map(([label,value])=><div key={label} className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="font-semibold tabular-nums">{value}</p></div>)}</div>
      {comparison.differences.length>0?<div className="max-h-96 overflow-auto rounded-lg border"><table className="w-full min-w-[34rem] text-left text-sm"><thead className="sticky top-0 bg-muted"><tr>{["Employee","Difference","Evidence","Recorded"].map(label=><th className="p-3" key={label}>{label}</th>)}</tr></thead><tbody>{comparison.differences.map((d,i)=><tr className="border-t" key={i}><td className="p-3">{name(d.employeeId)}</td><td className="p-3">{labels[d.kind]}{d.field&&<span className="block text-xs text-muted-foreground">{d.field.replace(/_pence$/,"").replace(/_/g," ")}</span>}</td><td className="p-3 tabular-nums">{fmt(d.expected)}</td><td className="p-3 tabular-nums">{fmt(d.recorded)}</td></tr>)}</tbody></table></div>:<p className="text-sm">All supplied rows agree with the recorded employee amounts. Separately confirm the roster, year-to-date values, deductions, tax rules and funding before independent review.</p>}
      {!slips.length&&<p role="note" className="text-sm text-muted-foreground">This preparation header has no persisted payroll figures. The evidence preview cannot populate the run. A transactional, authorised payroll import procedure is still required.</p>}
    </div>}
    </>}
  </CardContent></Card>;
}
