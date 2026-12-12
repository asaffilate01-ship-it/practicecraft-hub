import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { financialKinds, inspectFinancialEvents, MAX_FINANCIAL_FILE_BYTES, type FinancialPreflight } from "@/lib/financialEventPreflight";

const labels = { sale: "Sales", refund: "Refunds", "processing-fee": "Processing fees", settlement: "Settlements" };
const gbp = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
const sample = JSON.stringify([{ version: 1, source: "meal-deck", source_account: "example-merchant", event_id: "example-sale", kind: "sale", accounting_date: "2026-12-12", currency: "GBP", gross_minor: 1200, net_minor: 1000, tax_minor: 200 }]);

export function FinancialEventPreflight() {
  const [result, setResult] = useState<FinancialPreflight | null>(null);
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const clear = () => {
    generation.current++;
    setResult(null);
    setBusy(false);
    if (input.current) input.current.value = "";
  };
  const read = async (file: File) => {
    const request = ++generation.current;
    setResult(null);
    setBusy(true);
    try {
      const checked = file.size > MAX_FINANCIAL_FILE_BYTES
        ? { ok: false as const, errors: ["File exceeds 256 KiB."] }
        : inspectFinancialEvents(await file.text());
      if (request === generation.current) setResult(checked);
    } catch {
      if (request === generation.current) setResult({ ok: false, errors: ["File could not be read."] });
    } finally {
      if (request === generation.current) setBusy(false);
    }
  };
  return <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-6" aria-labelledby="financial-preflight-title">
    <div><h2 id="financial-preflight-title" className="text-lg font-semibold">Financial connector file preflight</h2>
      <p className="mt-1 text-sm text-muted-foreground">Validate a proposed version 1 GBP event export locally before connector testing. Only opaque source references and accounting amounts are supported. Do not include names, emails, bank details or other personal data.</p></div>
    <p className="rounded-lg border p-3 text-sm">No file is uploaded or saved. This checks format, arithmetic and within-file duplicates only. It does not verify authenticity, company ownership, VAT treatment, external duplicates, settlement matching or ledger posting.</p>
    <div className="space-y-2">
      <label htmlFor="financial-event-file" className="block text-sm font-medium">JSON event array (maximum 256 KiB)</label>
      <input id="financial-event-file" ref={input} type="file" accept=".json,application/json" className="block w-full min-w-0 rounded-md border bg-background p-2 text-sm" onChange={event => {
        const file = event.target.files?.[0];
        if (file) void read(file); else clear();
      }}/>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="min-h-11" onClick={() => { clear(); setResult(inspectFinancialEvents(sample)); }}>Try fictional example</Button>
        <Button type="button" variant="outline" className="min-h-11" onClick={clear}>Clear</Button>
      </div>
    </div>
    {busy && <p role="status" className="text-sm">Checking file locally…</p>}
    {result && result.ok === false && <div role="alert" className="rounded-lg border border-destructive/40 p-3 text-sm text-destructive">{result.errors.join(" ")}</div>}
    {result?.ok === true && <div className="space-y-3">
      <p role="status" className="text-sm font-medium">{result.count} events passed local format checks · {result.source} · {result.first_date} to {result.last_date}</p>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{financialKinds.map(kind => <article key={kind} className="min-w-0 rounded-lg border p-3"><h3 className="text-sm font-medium">{labels[kind]}</h3><p className="mt-1 text-lg font-semibold tabular-nums break-all">{gbp.format(result.summary[kind].gross_minor / 100)}</p><p className="text-xs text-muted-foreground">{result.summary[kind].count} events · reported gross</p></article>)}</div>
      <p className="text-xs text-muted-foreground">These categories are separate source totals, not net revenue or a reconciled balance. Nothing has been posted.</p>
    </div>}
  </section>;
}
