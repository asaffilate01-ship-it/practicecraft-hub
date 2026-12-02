import {useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
import {useWorkspaceNavigation} from "@/hooks/useWorkspaceNavigation";
import {assessFeeTime} from "@/lib/feeAllocationReadiness";
import {feeInvoiceWindow,inspectFeeInvoice,previewFeeAmount} from "@/lib/feeAllocationPreview";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Label} from "@/components/ui/label";
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from "@/components/ui/select";

const money=(p:number)=>new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"}).format(p/100);
export function FeeAllocationPreview({entryId,clientId}:{entryId:string;clientId:string}){
  const nav=useWorkspaceNavigation();
  const {tenantId,user}=nav;
  const allowed=!!tenantId&&!!user&&!nav.loading&&nav.hasWorkspace("/reports")&&nav.hasWorkspace("/time")&&nav.hasWorkspace("/billing")&&nav.access.can("tasks","approve")&&nav.access.can("clients","view");
  const scope=[tenantId,user?.id,nav.access.role,entryId,clientId,allowed];
  const [invoiceId,setInvoiceId]=useState("");
  const [lineId,setLineId]=useState("");
  const [amount,setAmount]=useState("");
  const source=useQuery({
    queryKey:["fee-preview-source",...scope],
    enabled:allowed,
    queryFn:async()=>{
      const {data:entry,error}=await supabase.from("time_entries").select("id,client_id,task_id,date,duration_minutes,is_billable,rate_pence,status").eq("tenant_id",tenantId!).eq("client_id",clientId).eq("id",entryId).single();
      if(error||!entry||!entry.task_id)throw new Error("Time evidence unavailable");
      const task=await supabase.from("tasks").select("id,client_id").eq("tenant_id",tenantId!).eq("client_id",clientId).eq("id",entry.task_id).single();
      if(task.error||!task.data||assessFeeTime(entry,new Map([[task.data.id,task.data]])).kind!=="candidate")throw new Error("Current task or approval evidence unavailable");
      const window=feeInvoiceWindow(entry.date);
      const invoices=await supabase.from("invoices").select("id,client_id,issue_date,invoice_number,status,subtotal,vat_amount,total,amount_paid",{count:"exact"}).eq("tenant_id",tenantId!).eq("client_id",clientId).in("status",["sent","overdue","paid","partially_paid"]).gte("issue_date",window.from).lte("issue_date",window.to).order("issue_date").limit(100);
      if(invoices.error||!invoices.data||invoices.count!==invoices.data.length)throw new Error("Complete invoice candidates unavailable");
      return {entry,task:task.data,invoices:invoices.data,window};
    }
  });
  const invoice=source.isSuccess&&!source.isError?source.data.invoices.find(i=>i.id===invoiceId):undefined;
  const details=useQuery({
    queryKey:["fee-preview-invoice",...scope,invoiceId,invoice,source.data?.entry,source.data?.task],
    enabled:allowed&&!!invoice&&source.isSuccess&&!source.isError,
    queryFn:async()=>{
      const current=await supabase.from("invoices").select("id,client_id,issue_date,status,subtotal,vat_amount,total,amount_paid").eq("tenant_id",tenantId!).eq("client_id",clientId).eq("id",invoiceId).single();
      if(current.error||!current.data)throw new Error("Invoice unavailable");
      const lines=await supabase.from("invoice_lines").select("id,invoice_id,description,quantity,unit_price,vat_rate,line_total",{count:"exact"}).eq("invoice_id",invoiceId).limit(100);
      if(lines.error||!lines.data||lines.count!==lines.data.length||!source.data)throw new Error("Complete invoice lines unavailable");
      return inspectFeeInvoice(source.data.entry,source.data.task,current.data,lines.data);
    }
  });
  const selected=details.isSuccess&&!details.isError&&invoice?details.data.lines.find(l=>l.id===lineId):undefined;
  const proposed=(()=>{if(!selected||!details.data||!amount.trim())return null;try{return previewFeeAmount(details.data.timeValuePence,selected.netPence,amount);}catch{return null;}})();
  if(!allowed)return null;
  return <section className="mt-3 space-y-3 rounded-lg border bg-muted/20 p-3" aria-label="Fee allocation preparation">
    <h4 className="font-semibold">Invoice-line comparison</h4>
    <p className="text-xs text-muted-foreground">Read-only preparation. The search covers issued invoices for this client from the work date to 90 days later. A matching invoice is not proof of allocation. Previous allocations and write-offs are unknown.</p>
    {source.isError?<p role="alert">Current evidence or complete invoice candidates unavailable. Refresh before relying on this review.</p>:source.isPending?<p role="status">Checking current time, task and invoice evidence…</p>:source.data&&<>
      <p className="text-sm">{source.data.invoices.length} invoice candidates · {source.data.window.from} to {source.data.window.to}</p>
      {source.data.invoices.length>0&&<div><Label>Recorded invoice</Label><Select value={invoiceId} onValueChange={v=>{setInvoiceId(v);setLineId("");setAmount("");}}><SelectTrigger aria-label="Recorded invoice"><SelectValue placeholder="Choose invoice"/></SelectTrigger><SelectContent>{source.data.invoices.map(i=><SelectItem key={i.id} value={i.id}>{i.invoice_number} · {i.issue_date}</SelectItem>)}</SelectContent></Select></div>}
      {invoice&&(details.isError?<p role="alert">Invoice-line reconciliation failed or records are incomplete.</p>:details.isPending?<p role="status">Reconciling invoice lines…</p>:details.data&&<>
        <p className="text-sm">Recorded time value: {money(details.data.timeValuePence)}</p>
        <div><Label>Invoice line</Label><Select value={lineId} onValueChange={v=>{setLineId(v);setAmount("");}}><SelectTrigger aria-label="Invoice line"><SelectValue placeholder="Choose line"/></SelectTrigger><SelectContent>{details.data.lines.map(l=><SelectItem key={l.id} value={l.id}>{l.description} · {money(l.netPence)}</SelectItem>)}</SelectContent></Select></div>
        {selected&&<div className="space-y-2"><p className="text-sm">Recorded line net amount: {money(selected.netPence)}</p><Label htmlFor={"fee-amount-"+entryId}>Hypothetical comparison amount (£, ex VAT)</Label><Input id={"fee-amount-"+entryId} inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)}/><p role="status" className="text-sm">{proposed!==null?"Within recorded upper bounds: "+money(proposed)+". Not confirmed available for allocation.":amount?"Enter a valid amount within the recorded time and line values.":"No amount entered."}</p></div>}
      </>)}
    </>}
    <Button variant="outline" disabled={source.isFetching||details.isFetching} onClick={()=>{setInvoiceId("");setLineId("");setAmount("");void source.refetch();}}>Refresh source evidence</Button>
    <p className="text-xs text-muted-foreground">Nothing is saved, allocated, posted or written off by this comparison.</p>
  </section>;
}
