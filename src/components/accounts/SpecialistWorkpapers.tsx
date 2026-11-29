import {useState} from "react";
import {Button} from "@/components/ui/button";
import {Card,CardContent,CardHeader,CardTitle,CardDescription} from "@/components/ui/card";
import {Input} from "@/components/ui/input";
import {Checkbox} from "@/components/ui/checkbox";
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from "@/components/ui/select";
import {reconcileCharityFunds,allocatePartnershipResult,signedPence,specialistMoney,type FundMovement,type PartnerAllocationSource} from "@/lib/specialistAccounts";

type Period={id:string;period_start:string;period_end:string};
type FundDraft={id:string;name:string;category:FundMovement["category"];opening:string;income:string;expenditure:string;transfers:string};
const newFund=():FundDraft=>({id:crypto.randomUUID(),name:"",category:"unrestricted",opening:"",income:"",expenditure:"",transfers:""});
export function CharityFundWorkpaper({period}:{period:Period}){
  const [rows,setRows]=useState<FundDraft[]>(()=>[newFund()]);
  const [reference,setReference]=useState("");
  const [expected,setExpected]=useState("");
  const [confirmed,setConfirmed]=useState(false);
  const update=(id:string,patch:Partial<FundDraft>)=>{setRows(current=>current.map(row=>row.id===id?{...row,...patch}:row));setConfirmed(false);};
  let result:ReturnType<typeof reconcileCharityFunds>|undefined,expectedPence:number|undefined,error="";
  if(confirmed)try{
    if(!reference.trim())throw new Error("Record the source accounts or fund ledger reference.");
    result=reconcileCharityFunds(rows.map(row=>({...row,opening:signedPence(row.opening),income:signedPence(row.income),expenditure:signedPence(row.expenditure),transfers:signedPence(row.transfers)})));
    expectedPence=signedPence(expected);
  }catch(e){result=undefined;error=e instanceof Error?e.message:"Fund workpaper unavailable.";}
  return <Card className="workspace-panel"><CardHeader><CardTitle className="text-base">Charity fund movement workpaper</CardTitle><CardDescription>{period.period_start} to {period.period_end} · Local draft reconciliation, not a statutory SoFA or approved accounts.</CardDescription></CardHeader><CardContent className="space-y-4">
    <p className="text-sm text-muted-foreground">Enter separate named unrestricted, restricted and endowment funds from verified source records. Use signed opening balances and transfers, non-negative income and expenditure, and explicitly enter zero where confirmed. Transfers into one fund must be offset elsewhere; restrictions require separate review.</p>
    <div className="space-y-3">{rows.map((row,i)=><div key={row.id} className="space-y-3 rounded-lg border p-3"><div className="flex items-center justify-between gap-2"><p className="font-medium text-sm">Fund {i+1}</p><Button variant="ghost" size="sm" disabled={rows.length===1} onClick={()=>{setRows(current=>current.filter(r=>r.id!==row.id));setConfirmed(false);}}>Remove</Button></div><div className="grid gap-3 sm:grid-cols-2">
    <label className="space-y-1 text-sm">Fund name<Input value={row.name} onChange={e=>update(row.id,{name:e.target.value})}/></label>
    <div className="space-y-1"><label className="text-sm">Fund category</label><Select value={row.category} onValueChange={v=>update(row.id,{category:v as FundDraft["category"]})}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="unrestricted">Unrestricted</SelectItem><SelectItem value="restricted">Restricted</SelectItem><SelectItem value="endowment">Endowment</SelectItem></SelectContent></Select></div>
    {([["opening","Opening balance (£)"],["income","Income (£)"],["expenditure","Expenditure (£)"],["transfers","Net transfers (£)"]] as const).map(([key,label])=><label className="space-y-1 text-sm" key={key}>{label}<Input inputMode="decimal" value={row[key]} onChange={e=>update(row.id,{[key]:e.target.value})}/></label>)}</div></div>)}</div>
    <Button variant="outline" disabled={rows.length>=100} onClick={()=>{setRows(current=>[...current,newFund()]);setConfirmed(false);}}>Add fund</Button>
    <div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1 text-sm">Source evidence reference<Input value={reference} onChange={e=>{setReference(e.target.value);setConfirmed(false);}}/></label><label className="space-y-1 text-sm">Independent closing fund total (£)<Input inputMode="decimal" value={expected} onChange={e=>{setExpected(e.target.value);setConfirmed(false);}}/></label></div>
    <label className="flex items-start gap-2 text-sm"><Checkbox checked={confirmed} onCheckedChange={v=>setConfirmed(v===true)}/>I have checked the supplied fund classification, movement amounts and source totals for this period.</label>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    {result&&<div className="space-y-3" role="region" aria-label="Fund reconciliation results"><div className="grid gap-2 sm:grid-cols-3">{([["Total income",result.totals.income],["Total expenditure",result.totals.expenditure],["Closing funds",result.totals.closing],["Net transfers",result.totals.transfers],["Independent closing total",expectedPence],["Difference",result.totals.closing-expectedPence!]] as const).map(([label,value])=><div className="rounded-lg border p-3" key={label}><p className="text-xs text-muted-foreground">{label}</p><p className="font-semibold tabular-nums">{specialistMoney(value)}</p></div>)}</div>
      {!result.transfersBalance&&<p role="alert" className="text-sm text-destructive">Internal transfers do not net to zero.</p>}{result.totals.closing!==expectedPence&&<p role="alert" className="text-sm text-destructive">Closing funds do not agree to the independent total.</p>}{result.negativeFunds.length>0&&<p role="alert" className="text-sm text-destructive">{result.negativeFunds.length} fund(s) have negative closing balances; review funding restrictions.</p>}
      <div className="overflow-x-auto"><table className="w-full min-w-[26rem] text-sm"><thead><tr className="border-b text-left"><th className="p-2">Fund</th><th className="p-2">Category</th><th className="p-2 text-right">Closing balance</th></tr></thead><tbody>{result.funds.map(f=><tr className="border-b" key={f.id}><td className="p-2">{f.name}</td><td className="p-2">{f.category}</td><td className="p-2 text-right tabular-nums">{specialistMoney(f.closing)}</td></tr>)}</tbody></table></div>
      {result.transfersBalance&&result.totals.closing===expectedPence&&result.negativeFunds.length===0&&<p className="text-sm font-medium">Entered movements reconcile to the supplied closing total. Independent accounting review remains required.</p>}
    </div>}
    <p className="text-xs text-muted-foreground">This comparison is not saved or submitted. Retain the reviewed fund schedule in the secure client evidence workspace.</p>
  </CardContent></Card>;
}

export function PartnershipAllocationWorkpaper({period,partners}:{period:Period;partners:PartnerAllocationSource[]}){
  const [amount,setAmount]=useState("");
  const [reference,setReference]=useState("");
  const [confirmed,setConfirmed]=useState(false);
  let result:ReturnType<typeof allocatePartnershipResult>|undefined,error="";
  if(confirmed)try{
    if(!reference.trim())throw new Error("Record the reviewed agreement and result evidence reference.");
    result=allocatePartnershipResult(signedPence(amount),partners,period.period_start,period.period_end);
  }catch(e){error=e instanceof Error?e.message:"Allocation unavailable.";}
  return <Card className="workspace-panel"><CardHeader><CardTitle className="text-base">Partner profit / loss allocation check</CardTitle><CardDescription>{period.period_start} to {period.period_end} · Full-period constant agreements only.</CardDescription></CardHeader><CardContent className="space-y-4">
    <p className="text-sm text-muted-foreground">Use the independently reviewed amount available for allocation, not an inferred taxable profit. Enter a negative figure for a loss. The workpaper uses the relevant stored profit or loss share, checks 100% coverage and distributes rounding residuals deterministically. It does not compute individual tax or statutory partner statements.</p>
    <div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1 text-sm">Confirmed amount for allocation (£)<Input inputMode="decimal" value={amount} onChange={e=>{setAmount(e.target.value);setConfirmed(false);}}/></label><label className="space-y-1 text-sm">Agreement and result evidence reference<Input value={reference} onChange={e=>{setReference(e.target.value);setConfirmed(false);}}/></label></div>
    <label className="flex items-start gap-2 text-sm"><Checkbox checked={confirmed} onCheckedChange={v=>setConfirmed(v===true)}/>I have confirmed the partner roster, applicable profit/loss ratios, agreement, source result and that no time-dependent or special allocation is required.</label>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    {result&&<div role="region" aria-label="Partner allocation results" className="space-y-3"><div className="overflow-x-auto"><table className="w-full min-w-[24rem] text-sm"><thead><tr className="border-b text-left"><th className="p-2">Partner</th><th className="p-2 text-right">Share</th><th className="p-2 text-right">Allocated result</th></tr></thead><tbody>{result.map(p=><tr className="border-b" key={p.id}><td className="p-2">{p.name}</td><td className="p-2 text-right tabular-nums">{p.percent}%</td><td className="p-2 text-right tabular-nums">{specialistMoney(p.amountPence)}</td></tr>)}<tr className="font-semibold"><td className="p-2">Total</td><td className="p-2 text-right">100%</td><td className="p-2 text-right">{specialistMoney(result.reduce((n,p)=>n+p.amountPence,0))}</td></tr></tbody></table></div><p className="text-sm">Preview reconciles exactly in whole pence. Review and retain the allocation schedule separately.</p></div>}
    <p className="text-xs text-muted-foreground">This local comparison is not saved, approved or submitted. Changed membership, agreement changes and special allocations require a separate workpaper.</p>
  </CardContent></Card>;
}
