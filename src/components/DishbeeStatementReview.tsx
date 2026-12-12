import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { inspectDishbeeStatement, MAX_STATEMENT_BYTES, type StatementEvidence } from "@/lib/dishbeeStatementEvidence";

const currency = new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"});
const money = (amount:number|null) => amount===null?"Not recorded":currency.format(amount/100);
export function DishbeeStatementReview() {
  const [result,setResult]=useState<StatementEvidence|null>(null);
  const [busy,setBusy]=useState(false);
  const input=useRef<HTMLInputElement>(null);
  const generation=useRef(0);
  const clear=()=>{generation.current++;setResult(null);setBusy(false);if(input.current)input.current.value="";};
  const read=async(file:File)=>{
    const request=++generation.current;
    setResult(null);setBusy(true);
    try {
      const next:StatementEvidence=file.size>MAX_STATEMENT_BYTES?{ok:false,error:"File exceeds 64 KiB."}:inspectDishbeeStatement(await file.text());
      if(generation.current===request)setResult(next);
    } catch { if(generation.current===request)setResult({ok:false,error:"File could not be read."}); }
    finally {if(generation.current===request)setBusy(false);}
  };
  return <section aria-labelledby="dishbee-statement-review-title" className="space-y-4 rounded-xl border bg-card p-4 sm:p-6">
    <div><h2 id="dishbee-statement-review-title" className="text-lg font-semibold">Dishbee statement evidence review</h2>
      <p className="mt-1 text-sm text-muted-foreground">In Dishbee Hive, open Finance &amp; settlement review, select the authorised company and download its statement review CSV. Open that CSV here to inspect the recorded amounts locally.</p></div>
    <p className="rounded-lg border p-3 text-sm">This is a manual evidence handoff. It does not establish VAT, bank receipt, paid fees, completed refunds, company ownership or ledger entries. No upload, transfer or posting takes place. Confirm the source company with the accountant before relying on these figures.</p>
    <div className="space-y-2"><label htmlFor="dishbee-review-file" className="block text-sm font-medium">Statement review CSV (maximum 64 KiB)</label>
      <input id="dishbee-review-file" type="file" ref={input} accept=".csv,text/csv" className="block w-full min-w-0 rounded-md border bg-background p-2 text-sm" onChange={e=>{const file=e.target.files?.[0];if(file)void read(file);else clear();}}/>
      <Button type="button" variant="outline" className="min-h-11" onClick={clear}>Clear review</Button></div>
    {busy&&<p role="status">Checking file locally…</p>}
    {result?.ok===false&&<p role="alert" className="rounded-lg border border-destructive/40 p-3 text-sm text-destructive">{result.error}</p>}
    {result?.ok===true&&<div className="space-y-3">
      <p role="status" className="text-sm font-medium">{result.periods.length} recorded statement periods · {result.limited?"Limited source sample":"Exported sample not flagged as limited"}</p>
      <dl className="grid gap-2 rounded-lg border p-3 text-xs sm:grid-cols-2">
        {([["Source company",result.companyReference],["Source venue",result.venueReference],["Source tenant",result.tenantReference],["Reported snapshot (UTC)",result.snapshot]] as const).map(([label,value])=><div key={label} className="min-w-0"><dt className="text-muted-foreground">{label}</dt><dd className="break-all font-medium">{value}</dd></div>)}
      </dl>
      {result.periods.map(period=><article key={period.id} className="space-y-2 rounded-lg border p-3">
        <h3 className="font-medium">{period.start} — {period.end}</h3>
        <p className="text-xs text-muted-foreground">{period.needsReview?"Needs financial review":"Reported calculation reconciles · payout not verified"}{period.overlaps?" · Overlapping periods — do not combine":""}</p>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">{([["Gross allocation",period.gross],["Commission",period.commission],["Recorded refunds",period.refunds],["Calculated net",period.net],["Separate brand fee",period.fee]] as const).map(([label,value])=><div key={label} className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="break-all text-sm font-semibold tabular-nums">{money(value)}</dd></div>)}</dl>
      </article>)}
      <p className="text-xs text-muted-foreground">Periods are intentionally not aggregated. No source company has been linked to a practice client and no financial records have been changed.</p>
    </div>}
  </section>;
}
