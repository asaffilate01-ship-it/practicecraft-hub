import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useWorkspaceNavigation } from "@/hooks/useWorkspaceNavigation";
import { useClientContext } from "@/contexts/ClientContext";
import { invoicePaymentTarget } from "@/lib/invoiceBankCandidates";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";

export function InvoicePaymentCandidates({invoiceId}:{invoiceId:string}){
  const nav=useWorkspaceNavigation();
  const {selectedClientId}=useClientContext();
  const {tenantId,user}=nav;
  const allowed=!!tenantId&&!!user&&!!selectedClientId&&!nav.loading&&nav.hasWorkspace("/invoice-entry")&&nav.hasWorkspace("/bank-feeds");
  const query=useQuery({
    queryKey:["invoice-bank-candidates",tenantId,user?.id,nav.access.role,selectedClientId,invoiceId,allowed],
    enabled:allowed,
    queryFn:async()=>{
      const invoice=await supabase.from("journal_entries").select("id,reference,entry_date,is_posted").eq("tenant_id",tenantId!).eq("client_id",selectedClientId!).eq("id",invoiceId).single();
      if(invoice.error||!invoice.data)throw new Error("Invoice unavailable");
      const lines=await supabase.from("journal_lines").select("debit,credit,chart_of_accounts(code,account_type,tenant_id)",{count:"exact"}).eq("journal_entry_id",invoiceId);
      if(lines.error||!lines.data||lines.count!==lines.data.length||lines.data.some(l=>l.chart_of_accounts?.tenant_id!==tenantId))throw new Error("Complete invoice lines unavailable");
      const target=invoicePaymentTarget(invoice.data,lines.data);
      const result=await supabase.from("bank_transactions").select("id,transaction_date,description,reference,amount_pence,categorisation_status,bank_connections!bank_transactions_bank_connection_id_fkey!inner(account_name)",{count:"exact"}).eq("tenant_id",tenantId!).eq("client_id",selectedClientId!).eq("bank_connections.tenant_id",tenantId!).eq("bank_connections.client_id",selectedClientId!).eq("bank_connections.currency","GBP").eq("amount_pence",target.amountPence).gte("transaction_date",target.from).lte("transaction_date",target.to).order("transaction_date").limit(100);
      if(result.error||!result.data||result.count==null)throw new Error("Candidate search unavailable");
      return {target,rows:result.data,count:result.count};
    },
  });
  if(!allowed)return <p role="status">Payment candidate review unavailable in this workspace.</p>;
  const money=(pence:number)=>new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"}).format(pence/100);
  return <section aria-label="Potential bank payment matches" className="space-y-3 rounded-xl border bg-card p-4">
    <h2 className="font-semibold">Potential bank payment matches</h2>
    <p className="text-sm text-muted-foreground">Read-only search of exact signed amounts for the 90 days following the invoice date (including that date). Candidates are not confirmed payments; partial payments, credits, refunds and allocation history are not evaluated.</p>
    {query.isPending?<p role="status">Checking invoice and bank records…</p>:query.isError?<div role="alert"><p>Unable to verify candidate records. Check the invoice and retry.</p><Button variant="outline" onClick={()=>void query.refetch()}>Retry</Button></div>:query.data&&<>
      <p className="text-sm">Search amount: {money(query.data.target.amountPence)} · {query.data.target.from} to {query.data.target.to}</p>
      <p role="status" className="text-sm text-muted-foreground">Showing {query.data.rows.length} of {query.data.count} exact-amount candidates. {query.data.count>1?"Multiple candidates: compare original evidence.":query.data.count===0?"No exact match in this search window.":"Verify original evidence before relying on this result."}</p>
      {query.data.rows.map(row=><article key={row.id} className="rounded-lg border p-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><span className="font-medium">{row.description}</span><span className="font-mono">{money(row.amount_pence)}</span></div><p className="text-muted-foreground">{row.transaction_date} · {row.bank_connections?.account_name||"Bank account"} · {row.categorisation_status}</p>{row.reference&&<p className="break-words">Reference: {row.reference}</p>}</article>)}
      <Button asChild variant="outline"><Link to="/bank-feeds">Open bank records</Link></Button>
    </>}
  </section>;
}
