import {useQuery} from "@tanstack/react-query";
import {Link} from "react-router-dom";
import {supabase} from "@/integrations/supabase/client";
import {usePortalInvoiceScope} from "@/hooks/usePortalInvoiceScope";
import {PORTAL_INVOICE_STATUSES,portalInvoiceBalance,portalInvoiceDate} from "@/lib/portalInvoice";
import {Card,CardContent} from "@/components/ui/card";
import {Badge} from "@/components/ui/badge";
import {Button} from "@/components/ui/button";
import {FileText,RefreshCw} from "lucide-react";

const money=(p:number)=>new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"}).format(p/100);
export default function PortalInvoicesPage(){
  const scope=usePortalInvoiceScope();
  const q=useQuery({
    queryKey:["portal-published-invoices",scope.tenantId,scope.userId,scope.role,scope.clientId,scope.allowed],
    enabled:scope.allowed,
    queryFn:async()=>{
      const {data,error,count}=await supabase.from("invoices").select("id,invoice_number,issue_date,due_date,total,amount_paid,status",{count:"exact"}).eq("tenant_id",scope.tenantId!).eq("client_id",scope.clientId!).in("status",PORTAL_INVOICE_STATUSES).order("issue_date",{ascending:false}).limit(100);
      if(error||!data||count==null)throw new Error("Invoice records unavailable");
      return {count,rows:data.map(invoice=>{try{return {invoice,balance:portalInvoiceBalance(invoice)};}catch{return {invoice,balance:null};}})};
    }
  });
  if(!scope.allowed)return <div className="p-4" role="status">{scope.loading?"Checking client access…":"Invoice workspace unavailable."}{scope.membership.isError&&<Button variant="outline" onClick={()=>void scope.membership.refetch()}>Retry access</Button>}</div>;
  return <div className="space-y-5 p-3 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-xl font-semibold">Your invoices</h1><p className="text-sm text-muted-foreground">Review issued invoices and recorded balances.</p></div><Button variant="outline" disabled={q.isFetching} onClick={()=>void q.refetch()}><RefreshCw className="mr-2 h-4 w-4"/>Refresh</Button></div>
    {q.isError?<p role="alert">Invoice records unavailable. Refresh to retry.</p>:q.isPending?<p role="status">Loading authorised invoices…</p>:q.data&&<>
      <p className="text-sm text-muted-foreground">Showing {q.data.rows.length} of {q.data.count} issued invoices. Recorded receipts are not independent confirmation of bank settlement.</p>
      {q.data.rows.length===0&&<Card><CardContent className="p-6 text-center text-sm text-muted-foreground"><FileText className="mx-auto mb-2 h-7 w-7"/>No issued invoices recorded.</CardContent></Card>}
      <div className="grid gap-3 lg:grid-cols-2">
        {q.data.rows.map(({invoice,balance})=><Card key={invoice.id}><CardContent className="space-y-3 p-4">
          <div className="flex flex-wrap items-start justify-between gap-2"><Link to={"/portal/invoices/"+invoice.id} className="break-all font-semibold text-primary underline-offset-4 hover:underline">{invoice.invoice_number}</Link><Badge variant="outline">{balance?invoice.status.replaceAll("_"," "):"Review required"}</Badge></div>
          <dl className="grid grid-cols-2 gap-3 text-sm"><div><dt className="text-muted-foreground">Issued</dt><dd>{portalInvoiceDate(invoice.issue_date)}</dd></div><div><dt className="text-muted-foreground">Due</dt><dd>{portalInvoiceDate(invoice.due_date)}</dd></div><div><dt className="text-muted-foreground">Invoice total</dt><dd className="font-semibold tabular-nums">{balance?money(balance.total):"—"}</dd></div><div><dt className="text-muted-foreground">Recorded outstanding</dt><dd className="font-semibold tabular-nums">{balance?money(balance.outstanding):"—"}</dd></div></dl>
          <Button asChild variant="outline" className="min-h-11 w-full"><Link to={"/portal/invoices/"+invoice.id}>{balance?.canPay?"Review invoice and payment":"View invoice"}</Link></Button>
        </CardContent></Card>)}
      </div>
    </>}
  </div>;
}
