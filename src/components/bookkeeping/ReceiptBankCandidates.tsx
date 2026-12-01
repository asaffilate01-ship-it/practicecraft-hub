import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useWorkspaceNavigation } from "@/hooks/useWorkspaceNavigation";
import { useClientContext } from "@/contexts/ClientContext";
import { receiptPaymentTarget } from "@/lib/receiptBankCandidates";
import { Button } from "@/components/ui/button";

export function ReceiptBankCandidates({documentId,clientId}:{documentId:string;clientId:string}){
  const nav=useWorkspaceNavigation();
  const {selectedClientId}=useClientContext();
  const {tenantId,user}=nav;
  const allowed=!!tenantId&&!!user&&!!clientId&&!!documentId&&!nav.loading&&(!selectedClientId||selectedClientId===clientId)&&nav.hasWorkspace("/receipt-reviews")&&nav.hasWorkspace("/bank-feeds")&&nav.access.can("documents","view");
  const [search,setSearch]=useState(false);
  const query=useQuery({
    queryKey:["receipt-bank-candidates",tenantId,user?.id,nav.access.role,clientId,documentId,allowed],
    enabled:allowed&&search,
    queryFn:async()=>{
      const source=await supabase.from("documents").select("id").eq("tenant_id",tenantId!).eq("client_id",clientId).eq("id",documentId).eq("document_type","receipt").single();
      if(source.error||!source.data)throw new Error("Receipt source unavailable");
      const extraction=await supabase.from("receipt_extractions").select("supplier_name,receipt_date,currency,total_gross_pence,total_net_pence,total_vat_pence").eq("tenant_id",tenantId!).eq("client_id",clientId).eq("document_id",documentId).single();
      if(extraction.error||!extraction.data)throw new Error("Receipt extraction unavailable");
      const target=receiptPaymentTarget(extraction.data);
      const result=await supabase.from("bank_transactions").select("id,transaction_date,description,reference,amount_pence,categorisation_status,bank_connections!bank_transactions_bank_connection_id_fkey!inner(account_name)",{count:"exact"}).eq("tenant_id",tenantId!).eq("client_id",clientId).eq("bank_connections.tenant_id",tenantId!).eq("bank_connections.client_id",clientId).eq("bank_connections.currency","GBP").eq("amount_pence",target.amountPence).gte("transaction_date",target.from).lte("transaction_date",target.to).order("transaction_date").limit(100);
      if(result.error||!result.data||result.count==null)throw new Error("Candidate search unavailable");
      return {target,rows:result.data,count:result.count};
    }
  });
  if(!allowed)return null;
  const money=(pence:number)=>new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"}).format(pence/100);
  return <section aria-label="Receipt bank payment candidates" className="rounded-xl border bg-card p-4 space-y-3">
    <h3 className="font-semibold">Check potential bank payments</h3>
    <p className="text-sm text-muted-foreground">Search for the exact outgoing GBP amount within seven days either side of the receipt date. This does not establish payment, allocation or VAT eligibility. Cash, split payments and refunds may not appear.</p>
    {!search?<Button variant="outline" onClick={()=>setSearch(true)}>Find payment candidates</Button>:query.isPending?<p role="status">Checking authorised bank records…</p>:query.isError?<div role="alert"><p>Unable to verify candidate records. Check the source and retry.</p><Button variant="outline" onClick={()=>void query.refetch()}>Retry</Button></div>:query.data&&<>
      <p className="text-sm">Search: {money(query.data.target.amountPence)} · {query.data.target.from} to {query.data.target.to}</p>
      <p role="status" className="text-sm text-muted-foreground">Showing {query.data.rows.length} of {query.data.count} candidates. {query.data.count===0?"No exact match in this window.":query.data.count>1?"Multiple candidates; verify the original evidence.":"Compare the original evidence before relying on this candidate."}</p>
      {query.data.rows.map(row=><article key={row.id} className="rounded-lg border p-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><span className="font-medium">{row.description}</span><span className="font-mono">{money(row.amount_pence)}</span></div><p className="text-muted-foreground">{row.transaction_date} · {row.bank_connections?.account_name||"Bank account"} · {row.categorisation_status}</p>{row.reference&&<p className="break-words">Reference: {row.reference}</p>}</article>)}
      <Button variant="outline" disabled={query.isFetching} onClick={()=>void query.refetch()}>Refresh candidates</Button>
    </>}
  </section>;
}
