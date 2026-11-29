import {useEffect,useRef,useState} from "react";
import {Card,CardContent,CardHeader,CardTitle,CardDescription} from "@/components/ui/card";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Checkbox} from "@/components/ui/checkbox";
import {Badge} from "@/components/ui/badge";
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from "@/components/ui/select";
import {Download,FileSpreadsheet} from "lucide-react";
import {toast} from "sonner";
import type {TBEntry} from "./TrialBalanceStep";
import {applyTrialBalanceImport,parseTrialBalanceCsv,openingBalancePreview,TB_CSV_HEADER,MAX_TB_BYTES,type ImportScope,type ImportMode} from "@/lib/trialBalanceImport";

const money=(n:number)=>new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"}).format(n/100);
type Props={entries:TBEntry[];onChange:(rows:TBEntry[])=>void;target:ImportScope;readOnly:boolean};
export function TrialBalanceEvidenceImport({entries,onChange,target,readOnly}:Props){
  const [mode,setMode]=useState<ImportMode>("current");
  const [start,setStart]=useState("");
  const [end,setEnd]=useState("");
  const [reference,setReference]=useState("");
  const [file,setFile]=useState<{name:string;csv:string}|null>(null);
  const [reading,setReading]=useState(false);
  const [fileError,setFileError]=useState("");
  const [confirmed,setConfirmed]=useState(false);
  const [equity,setEquity]=useState("");
  const [openingConfirmed,setOpeningConfirmed]=useState(false);
  const seq=useRef(0), input=useRef<HTMLInputElement>(null);
  const scopeKey=[target.clientId,target.start,target.end,mode,start,end].join(":");
  useEffect(()=>{seq.current++;setFile(null);setReading(false);setFileError("");setConfirmed(false);setOpeningConfirmed(false);setEquity("");if(input.current)input.current.value="";return()=>{seq.current++;};},[scopeKey,readOnly]);
  const scope=mode==="current"?target:{clientId:target.clientId,start,end};
  let source:ReturnType<typeof parseTrialBalanceCsv>|undefined,error=fileError;
  if(file&&!reading)try{source=parseTrialBalanceCsv(file.csv,scope);}catch(e){error=e instanceof Error?e.message:"Import validation failed.";}
  let candidate:TBEntry[]|undefined,applyError="";
  if(source)try{candidate=applyTrialBalanceImport(entries,source,target,mode,true);}catch(e){applyError=e instanceof Error?e.message:"Import unavailable.";}
  let opening:ReturnType<typeof openingBalancePreview>|undefined,openingError="";
  if(source&&mode==="comparative"&&openingConfirmed)try{
    if(!confirmed||!reference.trim()||source.scope.end>=target.start)throw new Error("Confirm the prior closing evidence first.");
    const next=new Date(Date.parse(source.scope.end)+86400000).toISOString().slice(0,10);
    if(next!==target.start)throw new Error("The prior closing period must immediately precede this period for an opening-balance preview.");
    opening=openingBalancePreview(source,equity);
  }catch(e){openingError=e instanceof Error?e.message:"Opening balance preview unavailable.";}
  const clear=()=>{seq.current++;setFile(null);setFileError("");setReading(false);setConfirmed(false);setOpeningConfirmed(false);setEquity("");if(input.current)input.current.value="";};
  const chooseFile=async(selected:File|undefined)=>{
    seq.current++;setFile(null);setFileError("");setConfirmed(false);setOpeningConfirmed(false);setEquity("");setReading(false);
    if(!selected||readOnly)return;
    if(!selected.name.toLowerCase().endsWith(".csv")||selected.size<1||selected.size>MAX_TB_BYTES){setFileError("Choose a CSV file up to 1 MB.");return;}
    const id=++seq.current;setReading(true);
    try{const csv=await selected.text();if(seq.current===id)setFile({name:selected.name,csv});}
    catch{if(seq.current===id)setFileError("The file could not be read.");}
    finally{if(seq.current===id)setReading(false);}
  };
  const template=()=>{
    const url=URL.createObjectURL(new Blob([TB_CSV_HEADER+"\r\n"],{type:"text/csv;charset=utf-8"}));
    const link=document.createElement("a");link.href=url;link.download="taxlounge-trial-balance-template.csv";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  const apply=()=>{
    if(readOnly||!confirmed||!source||!reference.trim())return;
    try{onChange(applyTrialBalanceImport(entries,source,target,mode,true));toast.success("Validated source copied into the draft. Save the trial balance and document the evidence reference.");setConfirmed(false);setOpeningConfirmed(false);}
    catch(e){toast.error(e instanceof Error?e.message:"Import unavailable.");}
  };
  if(readOnly)return null;
  return <Card className="workspace-panel"><CardHeader><div className="flex flex-wrap justify-between gap-2"><div><CardTitle className="text-base flex items-center gap-2"><FileSpreadsheet className="h-4 w-4"/> Trial balance evidence import</CardTitle><CardDescription>Validate an accountant-prepared CSV before adding figures to the draft.</CardDescription></div><Badge variant="outline">Preview before applying</Badge></div></CardHeader><CardContent className="space-y-4">
    <p className="text-sm text-muted-foreground">Import current-year net balances first into an empty draft, or add earlier-year comparatives without changing current-year amounts or adjustments. Files are read locally; this is not PDF/OCR extraction or proof that the accounts are correct.</p>
    <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1"><label className="text-sm font-medium">Source type</label><Select value={mode} onValueChange={v=>setMode(v as ImportMode)}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="current">Current-year trial balance</SelectItem><SelectItem value="comparative">Prior closing accounts / comparative trial balance</SelectItem></SelectContent></Select></div><label className="space-y-1 text-sm font-medium">Source evidence reference<Input value={reference} maxLength={160} onChange={e=>{setReference(e.target.value);setConfirmed(false);setOpeningConfirmed(false);}} placeholder="Signed accounts or verified TB export"/></label>
    {mode==="comparative"&&<><label className="space-y-1 text-sm font-medium">Prior period start<Input type="date" value={start} onChange={e=>setStart(e.target.value)}/></label><label className="space-y-1 text-sm font-medium">Prior period end<Input type="date" value={end} onChange={e=>setEnd(e.target.value)}/></label></>}
    </div>
    <div className="rounded-lg border p-3 space-y-1 text-sm"><p>Client identifier: <code className="break-all text-xs">{target.clientId}</code></p><p>Source period: {scope.start||"Not selected"} to {scope.end||"Not selected"}</p><p className="text-xs text-muted-foreground">Repeat the source client ID and dates in every CSV row. Use the exact header, decimal GBP with explicit zero amounts, and one net balance per account.</p></div>
    <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={template}><Download className="mr-2 h-4 w-4"/>Download blank CSV template</Button><Button variant="ghost" disabled={!file&&!error&&!reading} onClick={clear}>Clear file</Button></div>
    <label className="space-y-1 text-sm font-medium">Select trial balance CSV<Input ref={input} type="file" accept=".csv,text/csv" onChange={e=>void chooseFile(e.target.files?.[0])}/></label>
    {reading&&<p role="status">Reading file…</p>}{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    {source&&<div className="space-y-3"><p className="text-sm break-all">{file?.name} · {source.entries.length} accounts</p><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{[["Debits",source.debitPence],["Credits",source.creditPence],["Difference",source.debitPence-source.creditPence]].map(([label,n])=><div className="rounded-lg border p-3" key={String(label)}><p className="text-xs text-muted-foreground">{label}</p><p className="font-semibold tabular-nums">{money(Number(n))}</p></div>)}</div>
      {applyError&&<p role="alert" className="text-sm text-destructive">{applyError}</p>}
      <div className="max-h-72 overflow-auto rounded-lg border"><table className="w-full min-w-[32rem] text-sm"><thead className="sticky top-0 bg-muted"><tr className="text-left">{["Code","Account","Type","Debit","Credit"].map(t=><th className="p-2" key={t}>{t}</th>)}</tr></thead><tbody>{source.entries.map(row=><tr className="border-t" key={row.account_code}><td className="p-2">{row.account_code}</td><td className="p-2">{row.account_name}</td><td className="p-2">{row.account_type}</td><td className="p-2 tabular-nums">{money(row.debit_pence)}</td><td className="p-2 tabular-nums">{money(row.credit_pence)}</td></tr>)}</tbody></table></div>
      <label className="flex gap-2 items-start text-sm"><Checkbox checked={confirmed} onCheckedChange={v=>{setConfirmed(v===true);setOpeningConfirmed(false);}}/>I have verified the source belongs to this client and period, confirmed all mappings and classifications, and checked the figures against the original evidence.</label>
      <Button className="min-h-11" disabled={!confirmed||!reference.trim()||!candidate} onClick={apply}>{mode==="current"?"Apply current-year draft balances":"Apply comparative balances"}</Button>
      {mode==="comparative"&&<div className="rounded-xl border p-4 space-y-3"><h3 className="font-semibold text-sm">Opening balance preview</h3><p className="text-xs text-muted-foreground">For an immediately preceding closing trial balance only. Choose the accountant-confirmed equity account to close the residual profit or loss. Do not apply this to a ledger that already includes opening balances.</p><Select value={equity} onValueChange={v=>{setEquity(v);setOpeningConfirmed(false);}}><SelectTrigger><SelectValue placeholder="Choose closing equity account"/></SelectTrigger><SelectContent>{source.entries.filter(e=>e.account_type==="equity").map(e=><SelectItem key={e.account_code} value={e.account_code}>{e.account_code} · {e.account_name}</SelectItem>)}</SelectContent></Select><label className="flex items-start gap-2 text-sm"><Checkbox checked={openingConfirmed} disabled={!confirmed||!reference.trim()||!equity} onCheckedChange={v=>setOpeningConfirmed(v===true)}/>I have confirmed these are final prior closing balances and the selected equity closing treatment is appropriate.</label>{openingError&&<p role="alert" className="text-sm text-destructive">{openingError}</p>}{opening&&<><p className="text-sm">Residual profit / (loss) closed to equity: <strong>{money(opening.profitPence)}</strong> · Opening debit / credit: {money(opening.debitPence)} each.</p><div className="max-h-64 overflow-auto"><table className="w-full text-sm min-w-[24rem]"><thead><tr className="text-left"><th className="p-2">Account</th><th className="p-2">Opening debit</th><th className="p-2">Opening credit</th></tr></thead><tbody>{opening.rows.map(row=><tr className="border-t" key={row.code}><td className="p-2">{row.code} · {row.name}</td><td className="p-2">{money(row.debitPence)}</td><td className="p-2">{money(row.creditPence)}</td></tr>)}</tbody></table></div><p className="text-xs text-muted-foreground">Comparison only. No current balances or ledger entries have been changed by this preview.</p></>}</div>}
    </div>}
    <p className="text-xs text-muted-foreground">Record the source reference in the existing year-end opening balance and evidence confirmations. The original CSV and preview are not uploaded or saved automatically. Draft balances are persisted only using the existing Save workflow.</p>
  </CardContent></Card>;
}
