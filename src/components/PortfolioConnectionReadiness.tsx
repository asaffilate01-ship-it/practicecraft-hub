import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Copy, FileText } from "lucide-react";
import { portfolioConnections, portfolioConnectionChecklist, type PortfolioConnectionKey } from "@/lib/portfolioConnectionReadiness";

export function PortfolioConnectionReadiness() {
  const [selected, setSelected] = useState<PortfolioConnectionKey>("taxnuvia");
  const [feedback, setFeedback] = useState("");
  const item = portfolioConnections.find(connection => connection.key === selected)!;
  const checklist = portfolioConnectionChecklist(selected) ?? "";
  const copy = async () => {
    setFeedback("");
    try {
      if (!navigator.clipboard) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(checklist);
      setFeedback("Setup checklist copied. No connection or transfer was created.");
    } catch {
      setFeedback("Copy unavailable. Select and copy the checklist text manually.");
    }
  };
  return <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-6" aria-labelledby="portfolio-connections-title">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 id="portfolio-connections-title" className="text-lg font-semibold">Portfolio connections</h2><p className="mt-1 text-sm text-muted-foreground">Prepare a controlled connection between TaxLounge and a separate product. The catalogue is a planning aid, not a list of working integrations.</p></div>
      <Badge variant="outline">Planning only</Badge>
    </div>
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
      <div className="space-y-2" role="group" aria-label="Proposed connection">
        {portfolioConnections.map(connection => <button type="button" key={connection.key} aria-pressed={selected === connection.key}
          onClick={() => { setSelected(connection.key); setFeedback(""); }}
          className={"w-full rounded-lg border p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring " + (selected === connection.key ? "border-primary bg-muted" : "hover:bg-muted/40")}>
          <span className="block text-sm font-medium">{connection.name}</span><span className="mt-1 block text-xs text-muted-foreground">{connection.purpose}</span>
        </button>)}
      </div>
      <div className="min-w-0 space-y-3 rounded-lg border p-4">
        <div className="flex items-start gap-2"><FileText aria-hidden="true" className="mt-1 h-4 w-4 shrink-0"/><div><h3 className="font-semibold">{item.name} setup checklist</h3><p className="text-xs text-muted-foreground">{item.direction}</p></div></div>
        <label htmlFor="portfolio-checklist" className="block text-sm font-medium">Non-sensitive setup requirements</label>
        <textarea id="portfolio-checklist" readOnly value={checklist} rows={12} className="w-full resize-y rounded-md border bg-background p-3 text-sm"/>
        <Button type="button" variant="outline" className="min-h-11" onClick={() => void copy()}><Copy aria-hidden="true" className="mr-2 h-4 w-4"/>Copy setup checklist</Button>
        {feedback && <p role="status" className="text-sm">{feedback}</p>}
        <p className="text-xs text-muted-foreground">No provider links, external requests, client data, financial credentials or activation controls are present. Product identity and authority must be approved before a connector is built.</p>
      </div>
    </div>
  </section>;
}
