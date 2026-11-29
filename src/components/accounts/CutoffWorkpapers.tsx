import { useState } from "react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import type { TBEntry } from "./TrialBalanceStep";
import { parsePence } from "@/lib/quickEntry";
import { cutoffKinds, cutoffLabels, cutoffAccountTypes, cutoffAmount, applyCutoffDraft, readCutoffWorkpapers, removeCutoffDraft, type CutoffKind, type CutoffScope } from "@/lib/cutoffWorkpapers";

const money=(v:number|undefined)=>Number.isSafeInteger(v)?new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"}).format(v!/100):"—";
type Props={entries:TBEntry[];onChange:(rows:TBEntry[])=>void;scope:CutoffScope;readOnly:boolean};
export function CutoffWorkpapers({entries,onChange,scope,readOnly}:Props){
  const [kind,setKind]=useState<CutoffKind>("expense_accrual");
  const [reference,setReference]=useState("");
  const [reason,setReason]=useState("");
  const [amount,setAmount]=useState("");
  const [coverageStart,setCoverageStart]=useState("");
  const [coverageEnd,setCoverageEnd]=useState("");
  const [debitCode,setDebit]=useState("");
  const [creditCode,setCredit]=useState("");
  const [confirmed,setConfirmed]=useState(false);
  const apportioned=kind==="prepayment"||kind==="deferred_income";
  const [drType,crType]=cutoffAccountTypes[kind];
  const change=(setter:(v:string)=>void)=>(v:string)=>{setter(v);setConfirmed(false);};
  let records:ReturnType<typeof readCutoffWorkpapers>=[];
  let recordsError="";
  try{records=readCutoffWorkpapers(entries,scope);}catch(e){recordsError=e instanceof Error?e.message:"Workpapers unavailable.";}
  let preview:number|undefined,previewError="";
  if(amount.trim())try{preview=cutoffAmount(kind,parsePence(amount),apportioned?coverageStart:"",apportioned?coverageEnd:"",scope);}catch(e){previewError=e instanceof Error?e.message:"Calculation unavailable.";}
  const eligible=(type:string)=>entries.filter(row=>row.account_type===type&&row.account_code&&row.adjustment_debit_pence===0&&row.adjustment_credit_pence===0&&!row.adjustment_notes?.trim());
  const apply=()=>{
    if(readOnly||!confirmed)return;
    try{
      const updated=applyCutoffDraft(entries,{id:crypto.randomUUID(),kind,reference,reason,sourcePence:parsePence(amount),coverageStart:apportioned?coverageStart:"",coverageEnd:apportioned?coverageEnd:"",debitCode,creditCode,confirmed},scope);
      onChange(updated);setReference("");setReason("");setAmount("");setCoverageStart("");setCoverageEnd("");setDebit("");setCredit("");setConfirmed(false);
      toast.success("Balanced cut-off draft added. Save the trial balance to retain it.");
    }catch(e){toast.error(e instanceof Error?e.message:"Adjustment unavailable.");}
  };
  const remove=(id:string)=>{
    if(readOnly)return;
    try{onChange(removeCutoffDraft(entries,id,scope));setConfirmed(false);toast.success("Paired draft removed from the workpaper. Save to retain the change.");}
    catch(e){toast.error(e instanceof Error?e.message:"Reconcile the adjustment manually.");}
  };
  return <Card className="workspace-panel"><CardHeader><CardTitle className="text-base">Year-end cut-off workpapers</CardTitle><CardDescription>{scope.start} to {scope.end} · Accruals, prepayments and income cut-off</CardDescription></CardHeader><CardContent className="space-y-4">
    <p className="text-sm text-muted-foreground">Propose a balanced adjustment with a source reference. Confirm that the amount is supported, the accounts are correct and the adjustment has not already been recorded. No ledger posting, VAT calculation or automatic reversal takes place.</p>
    {recordsError&&<p role="alert" className="rounded-lg border border-destructive/40 p-3 text-sm text-destructive">{recordsError}</p>}
    {!readOnly&&<div className="space-y-4 rounded-xl border p-4">
      <div className="space-y-1"><Label>Adjustment type</Label><Select value={kind} onValueChange={v=>{setKind(v as CutoffKind);setDebit("");setCredit("");setConfirmed(false);}}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent>{cutoffKinds.map(k=><SelectItem value={k} key={k}>{cutoffLabels[k]}</SelectItem>)}</SelectContent></Select></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm">Evidence reference<Input maxLength={160} value={reference} onChange={e=>change(setReference)(e.target.value)} placeholder="Invoice, contract or workpaper reference"/></label>
        <label className="space-y-1 text-sm">{apportioned?"Full amount already recognised (£)":"Confirmed unrecorded amount (£)"}<Input inputMode="decimal" value={amount} onChange={e=>change(setAmount)(e.target.value)}/></label>
        {apportioned&&<><label className="space-y-1 text-sm">Service coverage starts<Input type="date" value={coverageStart} onChange={e=>change(setCoverageStart)(e.target.value)}/></label><label className="space-y-1 text-sm">Service coverage ends<Input type="date" value={coverageEnd} onChange={e=>change(setCoverageEnd)(e.target.value)}/></label></>}
        <div className="space-y-1"><Label>Debit account ({drType})</Label><Select value={debitCode} onValueChange={change(setDebit)}><SelectTrigger><SelectValue placeholder="Choose existing account"/></SelectTrigger><SelectContent>{eligible(drType).map(row=><SelectItem key={row.account_code} value={row.account_code}>{row.account_code} · {row.account_name}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-1"><Label>Credit account ({crType})</Label><Select value={creditCode} onValueChange={change(setCredit)}><SelectTrigger><SelectValue placeholder="Choose existing account"/></SelectTrigger><SelectContent>{eligible(crType).map(row=><SelectItem key={row.account_code} value={row.account_code}>{row.account_code} · {row.account_name}</SelectItem>)}</SelectContent></Select></div>
      </div>
      <p className="text-xs text-muted-foreground">{apportioned?"For amounts wholly recognised in this period, allocate the future service days using straight-line daily apportionment (inclusive coverage dates). Review the policy and original posting.":"Use a confirmed amount for goods or services received or earned by the period end but not yet recorded. This is not an automatic invoice or tax calculation."}</p>
      <label className="space-y-1 text-sm">Accountant rationale and evidence<Textarea value={reason} maxLength={600} onChange={e=>change(setReason)(e.target.value)} placeholder="Explain the recognition and amount, classification, and any reversal or settlement needed next period."/></label>
      <div className="rounded-lg bg-muted/40 p-3"><p className="text-xs text-muted-foreground">Proposed debit and credit (each)</p><p className="text-xl font-semibold tabular-nums">{money(preview)}</p>{previewError&&<p role="status" className="text-xs text-destructive">{previewError}</p>}</div>
      <label className="flex items-start gap-2 text-sm"><Checkbox checked={confirmed} onCheckedChange={v=>setConfirmed(v===true)}/>I have checked the source, original entries, selected accounts, accounting policy and amount, and confirm no duplicate adjustment exists.</label>
      <Button disabled={!!recordsError||!confirmed||!preview||!reference.trim()||reason.trim().length<12||!debitCode||!creditCode} onClick={apply} className="min-h-11">Apply balanced draft</Button>
    </div>}
    <div className="space-y-3"><h3 className="font-medium text-sm">Recorded draft pairs ({records.length})</h3>
      {!records.length&&!recordsError&&<p className="text-sm text-muted-foreground">No structured cut-off drafts recorded. Existing manual adjustments are unchanged.</p>}
      {records.map(record=><div key={record.id} className="rounded-xl border p-3 space-y-2"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="font-medium text-sm">{cutoffLabels[record.kind]}</p><p className="break-all text-xs text-muted-foreground">{record.reference}</p></div><Badge variant="outline">Balanced draft</Badge><span className="font-semibold tabular-nums">{money(record.amountPence)}</span></div><p className="text-sm">Debit {record.debitCode} · Credit {record.creditCode}</p>{record.coverageStart&&<p className="text-xs text-muted-foreground">Source {money(record.sourcePence)} · {record.coverageStart} to {record.coverageEnd}</p>}<p className="whitespace-pre-wrap break-words text-sm">{record.reason}</p>{!readOnly&&<Button variant="outline" size="sm" onClick={()=>remove(record.id)}>Remove intact draft pair</Button>}</div>)}
    </div>
    <p className="text-xs text-muted-foreground">Both rows retain the same period-bound evidence note. This workspace only uses existing unadjusted accounts and refuses to overwrite existing adjustments. Review all manual entries and next-period reversals separately.</p>
  </CardContent></Card>;
}
