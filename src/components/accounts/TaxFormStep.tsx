import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";
import type { TBEntry } from "./TrialBalanceStep";
import { taxMoney, type TaxCompData } from "./TaxComputationStep";
import { draftTaxBridge, estimateCorporationTax, taxEstimateFingerprint } from "@/lib/taxWorkpaper";

type Props = {
  entries: TBEntry[]; entityType: string; compData: TaxCompData;
  formData: Record<string,string>; onFormChange: (data: Record<string,string>)=>void;
  periodStart: string; periodEnd: string; clientName: string; companyNumber?: string; utr?: string; vatNumber?: string;
  readOnly?: boolean;
};
export function TaxFormStep({entries,entityType,compData,formData,onFormChange,periodStart,periodEnd,clientName,readOnly=false}: Props) {
  const company=entityType==="ltd";
  const form=company?"CT600":entityType==="partnership"?"SA800":"SA100 / SA103";
  let bridge:ReturnType<typeof draftTaxBridge>|undefined;
  let estimate:ReturnType<typeof estimateCorporationTax>|undefined;
  try {
    bridge=draftTaxBridge(entries,compData,company);
    if(company && compData.ctEstimate?.fingerprint===taxEstimateFingerprint(entries,periodStart,periodEnd,compData)) estimate=estimateCorporationTax(periodStart,periodEnd,compData.ctEstimate);
  }catch { /* Unsupported or incomplete inputs must not display a liability. */ }
  const update=(key:string,value:string)=>{if(!readOnly)onFormChange({...formData,[key]:value});};
  return <div className="space-y-4">
    <Card className="workspace-panel"><CardHeader><div className="flex flex-wrap items-start justify-between gap-2"><div><CardTitle className="text-base">{form} preparation handoff</CardTitle><CardDescription>{clientName} · {periodStart} to {periodEnd}</CardDescription></div><Badge variant="outline">Draft — not a statutory form</Badge></div></CardHeader><CardContent className="space-y-3">
      <p className="text-sm">This workpaper brings together the accounting result and draft adjustments. It does not generate a validated HMRC return, confirm a taxpayer declaration or authorise submission.</p>
      <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Accounting profit / (loss)</p><p className="font-semibold">{taxMoney(bridge?.accountingProfit)}</p></div><div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Draft tax bridge (not taxable total profits)</p><p className="font-semibold">{taxMoney(bridge?.bridge)}</p></div>{company&&<><div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Restricted estimated CT</p><p className="font-semibold">{taxMoney(estimate?.liabilityPence)}</p></div><div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Estimated marginal relief</p><p className="font-semibold">{taxMoney(estimate?.reliefPence)}</p></div></>}</div>
      <p className="text-xs text-muted-foreground">{company?"An estimate is not CT payable or a validated tax provision.":"Personal tax, partner allocations, NIC and payments on account require a separate year-specific computation."} A missing amount is unavailable, not zero.</p>
    </CardContent></Card>
    <Card><CardHeader><CardTitle className="text-base">Tax review and submission evidence</CardTitle><CardDescription>Record references, not declarations. Existing legacy form values are retained but do not represent a valid return.</CardDescription></CardHeader><CardContent className="space-y-4">
      <div className="space-y-1"><Label htmlFor="reviewed-computation">Reviewed tax computation reference</Label><Textarea id="reviewed-computation" value={formData.reviewed_computation_reference??""} disabled={readOnly} onChange={e=>update("reviewed_computation_reference",e.target.value)} placeholder="Reference the supporting workpaper and tax period."/></div>
      <div className="space-y-1"><Label htmlFor="tax-open-questions">Outstanding questions and adjustments</Label><Textarea id="tax-open-questions" value={formData.tax_open_questions??""} disabled={readOnly} onChange={e=>update("tax_open_questions",e.target.value)} placeholder="Record unresolved income, relief, allowance, tax rate or reconciliation questions."/></div>
      <div className="space-y-1"><Label htmlFor="tax-receipt-reference">External submission receipt reference, if separately verified</Label><Textarea id="tax-receipt-reference" value={formData.external_submission_reference??""} disabled={readOnly} onChange={e=>update("external_submission_reference",e.target.value)}/></div>
      <p className="text-xs text-muted-foreground">Recording a reference does not change the filing status. VAT returns use the separate VAT workspace.</p>
      <div className="flex flex-wrap gap-2"><Button variant="outline" asChild><Link to={company?"/corporation-tax":"/self-assessment"}>Tax workspace</Link></Button><Button variant="outline" asChild><Link to="/vat">VAT workspace</Link></Button></div>
    </CardContent></Card>
  </div>;
}
