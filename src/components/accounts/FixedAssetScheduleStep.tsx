import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Plus, Trash2, ChevronDown, Calculator } from "lucide-react";
import { assetSchedule, applyDepreciationDraft } from "@/lib/assetDepreciation";
import { parsePence } from "@/lib/quickEntry";
import type { TBEntry } from "./TrialBalanceStep";
import { toast } from "sonner";

export type FixedAsset = {
  id: string;
  description: string;
  category: string;
  acquisitionDate: string;
  availableForUseDate?: string;
  policyNote?: string;
  costPence: number;
  residualPence: number;
  usefulLifeYears: number;
  depreciationMethod: "straight_line" | "reducing_balance" | "aia" | "none";
  rbRate: number;
  bfDepreciationPence: number;
  disposalPence: number;
  disposalDate: string;
};
export type FixedAssetScheduleData = { assets: FixedAsset[]; aiaLimitPence: number; wdaRate: number };
// Retain legacy saved fields; do not infer tax allowances from book carrying amounts.
export const defaultFixedAssetScheduleData: FixedAssetScheduleData = { assets: [], aiaLimitPence: 0, wdaRate: 0 };
const categories = [
  ["plant_machinery", "Plant & machinery"], ["fixtures_fittings", "Fixtures & fittings"], ["office_equipment", "Office equipment"],
  ["computer_equipment", "Computer equipment"], ["motor_vehicles", "Motor vehicles"], ["leasehold_improvements", "Leasehold improvements"],
  ["land_buildings", "Land & buildings"],
];
const fmt = (v: number | null | undefined) => v == null || !Number.isSafeInteger(v) ? "—" : new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(v / 100);

type Props = {
  data: FixedAssetScheduleData;
  onChange: (data: FixedAssetScheduleData) => void;
  periodStart: string;
  periodEnd: string;
  entityType: string;
  entries?: TBEntry[];
  onAdjustments?: (entries: TBEntry[]) => void;
  readOnly?: boolean;
};

function MoneyField({label, value, onChange, disabled}: {label: string; value:number; onChange:(v:number)=>void; disabled:boolean}) {
  const [text, setText] = useState(Number.isSafeInteger(value) ? (value / 100).toFixed(2) : "");
  return <label className="space-y-1"><span className="text-xs font-medium">{label}</span><Input inputMode="decimal" disabled={disabled} value={text} onChange={e => {const next = e.target.value; setText(next); try {onChange(parsePence(next));} catch {onChange(-1);} }} aria-invalid={!Number.isSafeInteger(value) || value < 0}/></label>;
}

export function FixedAssetScheduleStep({ data, onChange, periodStart, periodEnd, entries = [], onAdjustments, readOnly = false }: Props) {
  const [expandedId,setExpandedId] = useState<string | null>(null);
  const [expense,setExpense] = useState("");
  const [contra,setContra] = useState("");
  const [confirmed,setConfirmed] = useState(false);
  const schedule = assetSchedule(data.assets,periodStart,periodEnd);
  const totals = schedule.totals;
  const update = (id:string, patch:Partial<FixedAsset>) => {
    if (readOnly) return;
    setConfirmed(false);
    onChange({...data, assets:data.assets.map(a=>a.id===id ? {...a,...patch}:a)});
  };
  const add = () => {
    if (readOnly) return;
    const id=crypto.randomUUID();
    onChange({...data,assets:[...data.assets,{id,description:"",category:"plant_machinery",acquisitionDate:"",availableForUseDate:"",policyNote:"",costPence:0,residualPence:0,usefulLifeYears:5,depreciationMethod:"straight_line",rbRate:25,bfDepreciationPence:0,disposalPence:0,disposalDate:""}]});
    setExpandedId(id);setConfirmed(false);
  };
  return <div className="space-y-4">
    <Card className="workspace-panel"><CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div><CardTitle className="text-base">Fixed asset register</CardTitle><CardDescription>{periodStart} to {periodEnd} · Draft accounting depreciation, separate from capital allowances.</CardDescription></div><Button className="min-h-11 gap-2" onClick={add} disabled={readOnly}><Plus className="h-4 w-4"/> Add asset</Button></CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">Confirm the available-for-use date and policy for every asset. The preview uses daily apportionment based on actual days in each calendar year, stops at disposal (excluding the disposal day), and never depreciates below residual value. Review whether that policy is appropriate before using it.</p>
        {!data.assets.length && <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No assets entered. Confirm separately whether the business has any fixed assets.</p>}
        {schedule.rows.map(({asset,value,error}) => <div key={asset.id} className="rounded-xl border p-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><button type="button" className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left" aria-expanded={expandedId===asset.id} onClick={()=>setExpandedId(expandedId===asset.id?null:asset.id)}><ChevronDown className="h-4 w-4 shrink-0"/><span className="font-medium">{asset.description || "New asset"}</span></button><Badge variant={error?"destructive":"secondary"}>{error?"Needs confirmation":"Calculated draft"}</Badge><Button variant="ghost" size="icon" disabled={readOnly} aria-label="Remove draft asset" onClick={()=>{onChange({...data,assets:data.assets.filter(a=>a.id!==asset.id)});setConfirmed(false);}}><Trash2 className="h-4 w-4"/></Button></div>
          {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-sm">{[["Cost",asset.costPence],["Period charge",value?.charge],["Closing NBV",value?.closingNBV],["Disposal gain / (loss)",value?.disposalGain]].map(([label,amount])=><div key={String(label)} className="rounded-lg bg-muted/40 p-2"><div className="text-xs text-muted-foreground">{label}</div><div className="font-semibold tabular-nums">{fmt(amount as number|undefined)}</div></div>)}</div>
          {expandedId===asset.id && <div className="grid gap-3 border-t pt-3 sm:grid-cols-2 xl:grid-cols-3">
            <label className="space-y-1"><span className="text-xs font-medium">Description</span><Input value={asset.description} disabled={readOnly} onChange={e=>update(asset.id,{description:e.target.value})}/></label>
            <div className="space-y-1"><Label>Category</Label><Select value={asset.category} disabled={readOnly} onValueChange={category=>update(asset.id,{category})}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent>{categories.map(([id,label])=><SelectItem key={id} value={id}>{label}</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-1"><Label>Accounting method</Label><Select value={asset.depreciationMethod} disabled={readOnly} onValueChange={value=>update(asset.id,{depreciationMethod:value as FixedAsset["depreciationMethod"]})}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="straight_line">Straight line</SelectItem><SelectItem value="reducing_balance">Reducing balance</SelectItem><SelectItem value="none">No depreciation (justify)</SelectItem>{asset.depreciationMethod==="aia"&&<SelectItem value="aia" disabled>Legacy AIA — correct method</SelectItem>}</SelectContent></Select></div>
            <label className="space-y-1"><span className="text-xs font-medium">Acquisition date</span><Input type="date" disabled={readOnly} value={asset.acquisitionDate} onChange={e=>update(asset.id,{acquisitionDate:e.target.value})}/></label>
            <label className="space-y-1"><span className="text-xs font-medium">Available for use</span><Input type="date" disabled={readOnly} value={asset.availableForUseDate??""} onChange={e=>update(asset.id,{availableForUseDate:e.target.value})}/></label>
            <MoneyField label="Cost (£)" value={asset.costPence} disabled={readOnly} onChange={costPence=>update(asset.id,{costPence})}/>
            <MoneyField label="Residual value (£)" value={asset.residualPence} disabled={readOnly} onChange={residualPence=>update(asset.id,{residualPence})}/>
            <MoneyField label="Opening accumulated depreciation (£)" value={asset.bfDepreciationPence} disabled={readOnly} onChange={bfDepreciationPence=>update(asset.id,{bfDepreciationPence})}/>
            {asset.depreciationMethod==="straight_line"&&<label className="space-y-1"><span className="text-xs font-medium">Useful life (years)</span><Input type="number" min="0.01" step="0.1" disabled={readOnly} value={asset.usefulLifeYears} onChange={e=>update(asset.id,{usefulLifeYears:Number(e.target.value)})}/></label>}
            {asset.depreciationMethod==="reducing_balance"&&<label className="space-y-1"><span className="text-xs font-medium">Annual reducing balance (%)</span><Input type="number" min="0.01" max="100" step="0.1" disabled={readOnly} value={asset.rbRate} onChange={e=>update(asset.id,{rbRate:Number(e.target.value)})}/></label>}
            <label className="space-y-1"><span className="text-xs font-medium">Disposal date (if sold / retired)</span><Input type="date" disabled={readOnly} value={asset.disposalDate} onChange={e=>update(asset.id,{disposalDate:e.target.value})}/></label>
            <MoneyField label="Disposal proceeds (£)" value={asset.disposalPence} disabled={readOnly} onChange={disposalPence=>update(asset.id,{disposalPence})}/>
            <label className="space-y-1 sm:col-span-2 xl:col-span-3"><span className="text-xs font-medium">Accountant policy / evidence confirmation</span><Textarea disabled={readOnly} value={asset.policyNote??""} onChange={e=>update(asset.id,{policyNote:e.target.value})} placeholder="Confirm useful life, residual value, availability, depreciation convention and supporting records. Separate land from depreciable buildings."/></label>
          </div>}
        </div>)}
      </CardContent></Card>
    <Card className="workspace-panel"><CardHeader><CardTitle className="text-base">Fixed asset movement workpaper</CardTitle><CardDescription>Totals are unavailable if any asset is incomplete. Disposal proceeds affect profit or loss, not the remaining asset cost.</CardDescription></CardHeader><CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{[
      ["Opening cost",totals?.openingCost],["Additions",totals?.additions],["Cost removed on disposal",totals?.disposalCost],["Closing cost",totals?.closingCost],["Opening accumulated depreciation",totals?.openingDepreciation],["Period depreciation",totals?.charge],["Depreciation removed on disposal",totals?.disposalDepreciation],["Closing accumulated depreciation",totals?.closingDepreciation],["Closing carrying value",totals?.closingNBV],["Disposal proceeds",totals?.proceeds],["Disposal gain / (loss)",totals?.disposalGain]
    ].map(([label,amount])=><div key={String(label)} className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="font-semibold tabular-nums">{fmt(amount as number|undefined)}</p></div>)}</CardContent></Card>
    <Card><CardHeader><CardTitle className="text-base">Proposed depreciation adjustment</CardTitle><CardDescription>Explicitly approve a balanced workpaper adjustment. This does not post a journal or change tax allowances. Disposal entries are reviewed separately.</CardDescription></CardHeader><CardContent className="space-y-3">
      <p className="text-lg font-semibold tabular-nums">{fmt(totals?.charge)}</p>
      {onAdjustments && <><div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1"><Label>Debit depreciation expense</Label><Select value={expense} disabled={readOnly} onValueChange={v=>{setExpense(v);setConfirmed(false);}}><SelectTrigger><SelectValue placeholder="Select expense account"/></SelectTrigger><SelectContent>{entries.filter(e=>e.account_type==="expense").map(e=><SelectItem key={e.account_code} value={e.account_code}>{e.account_code} · {e.account_name}</SelectItem>)}</SelectContent></Select></div><div className="space-y-1"><Label>Credit accumulated depreciation</Label><Select value={contra} disabled={readOnly} onValueChange={v=>{setContra(v);setConfirmed(false);}}><SelectTrigger><SelectValue placeholder="Select contra-asset account"/></SelectTrigger><SelectContent>{entries.filter(e=>e.account_type==="asset").map(e=><SelectItem key={e.account_code} value={e.account_code}>{e.account_code} · {e.account_name}</SelectItem>)}</SelectContent></Select></div></div>
        <label className="flex items-start gap-2 text-sm"><Checkbox checked={confirmed} disabled={readOnly} onCheckedChange={value=>setConfirmed(value===true)}/>I have checked the accounts and confirm this charge has not already been included in the ledger or adjustments.</label>
        <Button disabled={readOnly||!confirmed||!expense||!contra||!totals?.charge} onClick={()=>{try{onAdjustments(applyDepreciationDraft(entries,totals!.charge,expense,contra));setConfirmed(false);toast.success("Balanced draft adjustment added. Save the trial balance and review the workpaper.");}catch(e){toast.error(e instanceof Error?e.message:"Adjustment unavailable");}}}><Calculator className="mr-2 h-4 w-4"/> Apply to draft trial balance</Button></>}
      <p className="text-xs text-muted-foreground">Tax capital allowances require separate eligibility, tax-pool balances, period rules and accountant confirmation. No AIA or WDA is automatically calculated from this register.</p>
    </CardContent></Card>
  </div>;
}
