import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { TBEntry } from "./TrialBalanceStep";
import { parsePence } from "@/lib/quickEntry";
import { draftTaxBridge, estimateCorporationTax, taxEstimateFingerprint, validPence, CT_RULESET, CT_RATE_SOURCE, CT_RELIEF_SOURCE, type CtEstimateInputs } from "@/lib/taxWorkpaper";

export type TaxCompData = {
  disallowableExpenses: number; capitalAllowances: number; tradingLossesBf: number; otherIncome: number; charitableDonations: number;
  otherEmploymentIncome: number; propertyIncome: number; savingsInterest: number; dividendIncome: number; capitalGains: number;
  personalAllowance: number; pensionContributions: number; giftAid: number; partnerSharePercent: number;
  ctEstimate?: CtEstimateInputs & { fingerprint?: string };
  reviewNote?: string;
};
// Preserve legacy inputs without inferring their tax treatment.
export const defaultTaxCompData: TaxCompData = {
  disallowableExpenses:0,capitalAllowances:0,tradingLossesBf:0,otherIncome:0,charitableDonations:0,
  otherEmploymentIncome:0,propertyIncome:0,savingsInterest:0,dividendIncome:0,capitalGains:0,
  personalAllowance:0,pensionContributions:0,giftAid:0,partnerSharePercent:100,
};
export const taxMoney = (pence: number | null | undefined) => typeof pence==="number" && Number.isSafeInteger(pence) ? new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"}).format(pence/100) : "—";
type Props = {entries:TBEntry[];entityType:string;compData:TaxCompData;onChange:(data:TaxCompData)=>void;periodStart?:string;periodEnd?:string;readOnly?:boolean};
function AmountField({label,value,onChange,disabled=false}: {label:string;value:number|undefined;onChange:(value:number|undefined)=>void;disabled?:boolean}) {
  const [text,setText]=useState(validPence(value)?(value/100).toFixed(2):"");
  useEffect(()=>{ if(validPence(value))setText(current=>{try{return parsePence(current)===value?current:(value/100).toFixed(2)}catch{return (value/100).toFixed(2)}}); },[value]);
  return <label className="space-y-1"><span className="text-sm font-medium">{label}</span><Input inputMode="decimal" value={text} disabled={disabled} aria-invalid={!!text&&!validPence(value)} onChange={e=>{setText(e.target.value);try{onChange(parsePence(e.target.value));}catch{onChange(undefined);}}}/></label>;
}
export function TaxComputationStep({entries,entityType,compData,onChange,periodStart="",periodEnd="",readOnly=false}:Props) {
  const company=entityType==="ltd";
  let bridge:ReturnType<typeof draftTaxBridge>|undefined;let bridgeError="";
  try{bridge=draftTaxBridge(entries,compData,company);}catch(e){bridgeError=e instanceof Error?e.message:"Tax bridge unavailable";}
  const estimateInput=compData.ctEstimate??{};
  const fingerprint=taxEstimateFingerprint(entries,periodStart,periodEnd,compData);
  let estimate:ReturnType<typeof estimateCorporationTax>|undefined;let estimateError="";
  if(company&&bridge&&estimateInput.fingerprint===fingerprint){try{estimate=estimateCorporationTax(periodStart,periodEnd,estimateInput);}catch(e){estimateError=e instanceof Error?e.message:"Estimate unavailable";}}
  type AmountKey = "disallowableExpenses"|"capitalAllowances"|"tradingLossesBf"|"otherIncome"|"charitableDonations"|"otherEmploymentIncome"|"propertyIncome"|"savingsInterest"|"dividendIncome"|"capitalGains"|"personalAllowance"|"pensionContributions"|"giftAid";
  const field=(key:AmountKey,label:string)=><AmountField key={key} label={label} value={compData[key]} disabled={readOnly} onChange={v=>onChange({...compData,[key]:v??-1,ctEstimate:{...estimateInput,scopeConfirmed:false,fingerprint:undefined}})}/>;
  const patchEstimate=(patch:Partial<CtEstimateInputs>)=>onChange({...compData,ctEstimate:{...estimateInput,...patch,scopeConfirmed:false,fingerprint:undefined}});
  const confirm=()=>onChange({...compData,ctEstimate:{...estimateInput,scopeConfirmed:true,fingerprint}});
  return <div className="space-y-4">
    <Card className="workspace-panel"><CardHeader><CardTitle className="text-base">{company?"Corporation Tax":"Business tax"} preparation workpaper</CardTitle><CardDescription>Draft bridge from the signed adjusted trial balance. The bridge is not statutory taxable profit or a filed return.</CardDescription></CardHeader><CardContent className="space-y-4">
      {bridgeError&&<p role="alert" className="text-sm text-destructive">{bridgeError}</p>}
      <div className="grid gap-3 sm:grid-cols-3">{[["Recorded income",bridge?.income],["Accounting expenses",bridge?.expenses],["Accounting profit / (loss)",bridge?.accountingProfit]].map(([label,value])=><div key={String(label)} className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="font-semibold tabular-nums">{taxMoney(value as number|undefined)}</p></div>)}</div>
      <div className="grid gap-3 sm:grid-cols-2">{field("disallowableExpenses","Add back: reviewed disallowable expenses (£)")}{field("capitalAllowances","Deduct: reviewed capital allowances (£)")}{company&&<>{field("otherIncome","Additional income not already in accounts (£)")}{field("tradingLossesBf","Reviewed loss deductions (£)")}{field("charitableDonations","Reviewed qualifying donation deductions (£)")}</>}</div>
      <p className="text-sm">Draft adjusted result (losses retained): <strong>{taxMoney(bridge?.bridge)}</strong></p>
      <p className="text-xs text-muted-foreground">Confirm depreciation add-backs, relief eligibility, losses, capital allowances and double-counting separately. Negative results remain visible; no automatic relief claim is made.</p>
    </CardContent></Card>
    {company?<Card className="workspace-panel"><CardHeader><CardTitle className="text-base">Restricted Corporation Tax estimate</CardTitle><CardDescription>For eligible ordinary UK-resident, non-ring-fence companies with no associated companies, a full 12-month calendar-month accounting period, and no specialist tax regimes or additional charges. Unsupported cases require an external reviewed computation.</CardDescription></CardHeader><CardContent className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2"><AmountField label="Accountant-confirmed taxable total profits (£)" value={estimateInput.confirmedTaxablePence} disabled={readOnly} onChange={confirmedTaxablePence=>patchEstimate({confirmedTaxablePence})}/><AmountField label="Accountant-confirmed augmented profits (£)" value={estimateInput.augmentedPence} disabled={readOnly} onChange={augmentedPence=>patchEstimate({augmentedPence})}/></div>
      <label className="space-y-1"><span className="text-sm font-medium">Evidence and eligibility confirmation</span><Textarea value={estimateInput.evidence??""} disabled={readOnly} onChange={e=>patchEstimate({evidence:e.target.value})} placeholder="Reference the reviewed taxable and augmented profits, confirm no associated companies, eligibility for the standard rates/relief, and absence of specialist regimes or extra charges."/></label>
      <label className="flex items-start gap-2 text-sm"><Checkbox checked={estimateInput.scopeConfirmed===true&&estimateInput.fingerprint===fingerprint} disabled={readOnly||!bridge||!validPence(estimateInput.confirmedTaxablePence)||!validPence(estimateInput.augmentedPence)||!estimateInput.evidence?.trim()} onCheckedChange={checked=>checked===true?confirm():patchEstimate({})}/>I confirm these are independently checked inputs and the company meets the restricted calculation scope.</label>
      {estimateError&&<p role="alert" className="text-sm text-destructive">{estimateError}</p>}
      {estimateInput.scopeConfirmed&&estimateInput.fingerprint!==fingerprint&&<p role="alert" className="text-sm text-destructive">Source amounts changed; reconfirm the estimate inputs.</p>}
      <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Estimated CT before other charges or payments</p><p className="text-xl font-semibold">{taxMoney(estimate?.liabilityPence)}</p></div><div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Estimated marginal relief</p><p className="text-xl font-semibold">{taxMoney(estimate?.reliefPence)}</p></div></div>
      <p className="text-xs text-muted-foreground">{CT_RULESET}. Draft only, rounded to the nearest penny. <a className="underline" href={CT_RATE_SOURCE} target="_blank" rel="noreferrer">HMRC rates</a> · <a className="underline" href={CT_RELIEF_SOURCE} target="_blank" rel="noreferrer">Marginal relief formula</a>.</p>
    </CardContent></Card>:<Card><CardHeader><CardTitle className="text-base">{entityType==="partnership"?"Partnership":"Self Assessment"} evidence inputs</CardTitle><CardDescription>Collect source amounts; the system does not calculate personal tax, partner allocations, National Insurance, relief eligibility or payments on account from this simplified workpaper.</CardDescription></CardHeader><CardContent className="space-y-3"><div className="grid gap-3 sm:grid-cols-2">{field("otherEmploymentIncome","Employment income (£)")}{field("propertyIncome","Property income (£)")}{field("savingsInterest","Savings income (£)")}{field("dividendIncome","Dividends (£)")}{field("capitalGains","Capital gains (£)")}{field("personalAllowance","Reviewed personal allowance (£)")}{field("pensionContributions","Pension contributions (£)")}{field("giftAid","Gift Aid (£)")}</div><p className="text-sm text-muted-foreground">Tax liability: unavailable pending a reviewed, year-specific tax calculation.</p></CardContent></Card>}
    <Card><CardHeader><CardTitle className="text-base">Tax preparer's working notes</CardTitle><CardDescription>Record evidence references, uncertainties, outstanding questions and the separate reviewed computation. Notes do not constitute HMRC approval.</CardDescription></CardHeader><CardContent><Textarea value={compData.reviewNote??""} disabled={readOnly} onChange={e=>onChange({...compData,reviewNote:e.target.value})}/></CardContent></Card>
  </div>;
}
