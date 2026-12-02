import {useParams,Link,useSearchParams} from "react-router-dom";
import {useQuery} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
import {usePortalInvoiceScope} from "@/hooks/usePortalInvoiceScope";
import {PORTAL_INVOICE_STATUSES,inspectPortalInvoice,portalInvoiceDate} from "@/lib/portalInvoice";
import {Card,CardContent,CardHeader,CardTitle} from "@/components/ui/card";
import {Badge} from "@/components/ui/badge";
import {Button} from "@/components/ui/button";
import {ArrowLeft,RefreshCw} from "lucide-react";
import {InvoicePaymentButton} from "@/components/billing/InvoicePaymentButton";

const money=(p:number)=>new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"}).format(p/100);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export default function PortalInvoiceDetailPage(){
  const {invoiceId=""}=useParams();
  const [params]=useSearchParams();
  const scope=usePortalInvoiceScope();
  const q=useQuery({
    queryKey:["portal-published-invoice-detail",scope.tenantId,scope.userId,scope.role,scope.clientId,invoiceId,scope.allowed],
    enabled:scope.allowed&&uuid.test(invoiceId),
    queryFn:async()=>{
      const invoice=await supabase.from("invoices").select("id,invoice_number,issue_date,due_date,subtotal,vat_amount,total,amount_paid,status,notes").eq("tenant_id",scope.tenantId!).eq("client_id",scope.clientId!).eq("id",invoiceId).in("status",PORTAL_INVOICE_STATUSES).single();
      if(invoice.error||!invoice.data)throw new Error("Invoice unavailable");
      const lines=await supabase.from("invoice_lines").select("id,invoice_id,description,quantity,unit_price,vat_rate,line_total,invoices!inner(tenant_id,client_id,status)",{count:"exact"}).eq("invoice_id",invoiceId).eq("invoices.tenant_id",scope.tenantId!).eq("invoices.client_id",scope.clientId!).in("invoices.status",PORTAL_INVOICE_STATUSES).order("created_at").limit(100);
      if(lines.error||!lines.data||lines.count!==lines.data.length)throw new Error("Complete invoice lines unavailable");
      return {invoice:invoice.data,lines:lines.data,balance:inspectPortalInvoice(invoice.data,lines.data)};
    }
  });
  const data=scope.allowed&&q.isSuccess&&!q.isError?q.data:null;
  return <div className="mx-auto max-w-3xl space-y-5 p-3 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-2"><Button asChild variant="ghost"><Link to="/portal/invoices"><ArrowLeft className="mr-2 h-4 w-4"/>Back to invoices</Link></Button>{scope.allowed&&uuid.test(invoiceId)&&<Button variant="outline" disabled={q.isFetching} onClick={()=>void q.refetch()}><RefreshCw className="mr-2 h-4 w-4"/>Refresh</Button>}</div>
    {!scope.allowed?<p role="status">{scope.loading?"Checking client access…":"Invoice workspace unavailable."}</p>:!uuid.test(invoiceId)||q.isError?<p role="alert">Invoice or complete reconciled line records unavailable. Contact your practice if this persists.</p>:q.isPending?<p role="status">Checking invoice and line records…</p>:data&&<>
      {params.get("payment")==="success"&&<div role="status" className="rounded-xl border p-4 text-sm">You have returned from checkout. This return does not confirm payment. Refresh to review the recorded invoice status.</div>}
      {params.get("payment")==="cancelled"&&<p role="status" className="rounded-xl border p-4 text-sm">Checkout was closed. Review the recorded balance before trying again.</p>}
      <Card><CardHeader><div className="flex flex-wrap items-center justify-between gap-2"><CardTitle className="break-all">{data.invoice.invoice_number}</CardTitle><Badge variant="outline">{data.invoice.status.replaceAll("_"," ")}</Badge></div></CardHeader><CardContent className="space-y-5">
        <dl className="grid grid-cols-2 gap-3 text-sm"><div><dt className="text-muted-foreground">Issued</dt><dd>{portalInvoiceDate(data.invoice.issue_date)}</dd></div><div><dt className="text-muted-foreground">Due</dt><dd>{portalInvoiceDate(data.invoice.due_date)}</dd></div><div><dt className="text-muted-foreground">Net fees</dt><dd>{money(data.balance.net)}</dd></div><div><dt className="text-muted-foreground">VAT</dt><dd>{money(data.balance.vat)}</dd></div><div><dt className="text-muted-foreground">Gross total</dt><dd className="font-semibold">{money(data.balance.total)}</dd></div><div><dt className="text-muted-foreground">Recorded payments</dt><dd>{money(data.balance.paid)}</dd></div></dl>
        <div className="rounded-xl border bg-muted/30 p-4"><p className="text-sm text-muted-foreground">Recorded outstanding</p><p className="text-2xl font-semibold tabular-nums">{money(data.balance.outstanding)}</p></div>
        <section className="space-y-2" aria-label="Invoice line items"><h2 className="font-semibold">Invoice items</h2>{data.lines.map(line=><article key={line.id} className="space-y-2 rounded-lg border p-3 text-sm"><p className="break-words font-medium">{line.description}</p><dl className="grid grid-cols-2 gap-2 sm:grid-cols-4"><div><dt className="text-muted-foreground">Quantity</dt><dd>{line.quantity}</dd></div><div><dt className="text-muted-foreground">Unit price</dt><dd>{money(Math.round(line.unit_price*100))}</dd></div><div><dt className="text-muted-foreground">VAT rate</dt><dd>{line.vat_rate}%</dd></div><div><dt className="text-muted-foreground">Net amount</dt><dd>{money(Math.round(line.line_total*100))}</dd></div></dl></article>)}</section>
        {data.invoice.notes&&<p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{data.invoice.notes}</p>}
        {data.balance.canPay&&!q.isFetching&&<InvoicePaymentButton key={JSON.stringify([scope.tenantId,scope.userId,scope.clientId,invoiceId,data.balance.outstanding])} invoiceId={invoiceId}/>}
        <p className="text-xs text-muted-foreground">Checkout requires fresh server verification. Recorded payments and return URLs are not independent settlement evidence.</p>
      </CardContent></Card>
    </>}
  </div>;
}
