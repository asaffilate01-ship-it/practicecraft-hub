import { useState } from "react";
import { bankReviewSignals,type BankReviewRow } from "@/lib/bankReviewSignals";
import { Button } from "@/components/ui/button";

export function BankReviewSignals({rows}:{rows:readonly BankReviewRow[]}){
  const [expanded,setExpanded]=useState(false);
  const signals=bankReviewSignals(rows);
  const byId=new Map(rows.map(r=>[r.id,r]));
  const money=(p:number)=>Number.isSafeInteger(p)?new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"}).format(p/100):"—";
  return <section aria-label="Bank review signals" className="rounded-xl border bg-card p-4 space-y-3">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold">Bank review signals</h2><p className="text-sm text-muted-foreground">Local rule-based checks on {rows.length} loaded transactions. No data sent to an AI provider.</p></div><Button variant="outline" className="min-h-11" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>{expanded?"Hide":"Review"} {signals.length} signals</Button></div>
    <p className="text-xs text-muted-foreground">Filtered records only; not full statement reconciliation, duplicate proof or a confirmation of payment. No records are changed by this review.</p>
    {expanded&&<div className="space-y-2">{signals.length===0?<p className="text-sm">No signals found in the loaded records.</p>:signals.map((signal,i)=><article key={signal.kind+":"+i} className="rounded-lg border p-3 text-sm"><h3 className="font-medium">{signal.label}</h3>{signal.ids.map(id=>{const r=byId.get(id);return r&&<p key={id} className="mt-1 break-words text-muted-foreground">{r.transaction_date} · {money(r.amount_pence)} · {r.description} · {r.reference||"No reference"} · {r.categorisation_status}</p>;})}<p className="mt-2 text-xs text-muted-foreground">Compare the original bank and ledger evidence before making any correction.</p></article>)}</div>}
  </section>;
}
