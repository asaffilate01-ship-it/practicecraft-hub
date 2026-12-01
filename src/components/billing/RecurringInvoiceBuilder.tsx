import {useEffect,useState} from "react";
import {useQuery,useMutation,useQueryClient} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
import {useWorkspaceNavigation} from "@/hooks/useWorkspaceNavigation";
import {useClientContext} from "@/contexts/ClientContext";
import {buildRecurringTemplate} from "@/lib/billingIntegrity";
import {londonAccountingDate} from "@/lib/bookkeepingHandoff";
import {Button} from "@/components/ui/button";
import {Card,CardContent,CardHeader,CardTitle} from "@/components/ui/card";
import {Badge} from "@/components/ui/badge";
import {Input} from "@/components/ui/input";
import {Label} from "@/components/ui/label";
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from "@/components/ui/select";
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogFooter} from "@/components/ui/dialog";
import {toast} from "sonner";

const initial=(clientId="")=>({clientId,description:"",amount:"",vatRate:"20",frequency:"monthly",startDate:londonAccountingDate()});
const money=(p:number)=>Number.isSafeInteger(p)?new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"}).format(p/100):"—";

export function RecurringInvoiceBuilder(){
  const nav=useWorkspaceNavigation();
  const {tenantId,user}=nav;
  const {selectedClientId}=useClientContext();
  const allowed=!!tenantId&&!!user&&!nav.loading&&nav.hasWorkspace("/billing");
  const canEdit=allowed&&nav.access.can("billing","edit");
  const clientScope=JSON.stringify([tenantId,user?.id,nav.access.role,selectedClientId,canEdit]);
  const [open,setOpen]=useState(false);
  const [uncertain,setUncertain]=useState(false);
  const [form,setForm]=useState(()=>initial(selectedClientId||""));
  const queryClient=useQueryClient();
  useEffect(()=>{setOpen(false);setUncertain(false);setForm(initial(selectedClientId||""));},[clientScope,selectedClientId]);
  const templatesQ=useQuery({
    queryKey:["recurring-invoices",tenantId,user?.id,nav.access.role,selectedClientId,allowed],
    enabled:allowed,
    queryFn:async()=>{
      let q=supabase.from("recurring_invoice_templates").select("id,client_id,description,frequency,net_amount_pence,vat_rate,total_pence,next_issue_date,last_issued_at,is_active,clients!inner(legal_name)",{count:"exact"}).eq("tenant_id",tenantId!).eq("clients.tenant_id",tenantId!);
      if(selectedClientId)q=q.eq("client_id",selectedClientId);
      const {data,error,count}=await q.order("next_issue_date").limit(200);
      if(error||!data||count==null)throw new Error("Recurring templates unavailable");
      return {rows:data,count};
    }
  });
  const clientsQ=useQuery({
    queryKey:["recurring-client-options",tenantId,user?.id,nav.access.role,selectedClientId,canEdit],
    enabled:canEdit,
    queryFn:async()=>{
      let q=supabase.from("clients").select("id,legal_name",{count:"exact"}).eq("tenant_id",tenantId!).eq("status","active");
      if(selectedClientId)q=q.eq("id",selectedClientId);
      const {data,error,count}=await q.order("legal_name");
      if(error||!data||count!==data.length)throw new Error("Complete client options unavailable");
      return data;
    }
  });
  const clients=clientsQ.isSuccess&&!clientsQ.isError?clientsQ.data:[];
  const canDraft=canEdit&&!uncertain&&templatesQ.isSuccess&&!templatesQ.isError&&clientsQ.isSuccess&&!clientsQ.isError;
  const preview=(()=>{try{return buildRecurringTemplate({...form,tenantId:tenantId||""});}catch{return null;}})();
  const save=useMutation({
    mutationFn:async()=>{
      if(!canDraft||!tenantId||!user||!clients.some(c=>c.id===form.clientId)||(selectedClientId&&selectedClientId!==form.clientId))throw new Error("Select an authorised client and refresh templates");
      const payload=buildRecurringTemplate({...form,tenantId});
      const identity=await supabase.auth.getUser();
      if(identity.error||identity.data.user?.id!==user.id)throw new Error("Your session changed");
      const {data,error}=await supabase.from("recurring_invoice_templates").insert(payload).select("id").single();
      if(error||!data){setUncertain(true);throw new Error("Template save not confirmed; inspect records before retrying");}
    },
    onSuccess:()=>{void queryClient.invalidateQueries({queryKey:["recurring-invoices"]});setOpen(false);setForm(initial(selectedClientId||""));toast.success("Inactive recurring template saved");},
    onError:(error:Error)=>{void queryClient.invalidateQueries({queryKey:["recurring-invoices"]});toast.error(error.message);}
  });
  if(!allowed)return null;
  return <Card><CardHeader><CardTitle className="text-base">Recurring fee templates</CardTitle><p className="text-sm text-muted-foreground">Prepare inactive templates for recurring services. Recorded active flags and issue dates are not proof of a working scheduler. Activation and automatic invoice delivery are not available here.</p></CardHeader>
    <CardContent className="space-y-4">
      <Button disabled={!canDraft} onClick={()=>{setForm(initial(selectedClientId||""));setOpen(true);}}>New inactive template</Button>
      {uncertain&&<div role="alert" className="space-y-2 text-sm"><p>Previous save not confirmed. Inspect the template records before creating another.</p><Button variant="outline" onClick={async()=>{const result=await templatesQ.refetch();if(result.isSuccess){setOpen(false);setUncertain(false);}}}>Refresh templates</Button></div>}
      {clientsQ.isError&&canEdit&&<p role="alert">Client options unavailable.</p>}
      {templatesQ.isError?<div role="alert"><p>Templates unavailable.</p><Button variant="outline" onClick={()=>void templatesQ.refetch()}>Retry</Button></div>:templatesQ.isPending?<p role="status">Loading authorised templates…</p>:<>
        <p className="text-sm text-muted-foreground">Showing {templatesQ.data.rows.length} of {templatesQ.data.count} recorded templates.</p>
        {templatesQ.data.rows.map(t=><article key={t.id} className="rounded-lg border p-3 space-y-2 text-sm"><div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">{t.description}</span><Badge variant="outline">{t.is_active?"Recorded active":"Inactive"}</Badge></div><p>{t.clients?.legal_name} · {t.frequency}</p><p className="font-mono">{money(t.total_pence)} including recorded VAT</p><p className="text-muted-foreground">Recorded next issue: {t.next_issue_date||"—"} · Last issue: {t.last_issued_at||"—"}</p></article>)}
      </>}
      <Dialog open={open&&canEdit} onOpenChange={v=>{if(!save.isPending)setOpen(v);}}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>Prepare recurring fee template</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1"><Label>Client</Label><Select value={form.clientId} onValueChange={clientId=>setForm({...form,clientId})}><SelectTrigger aria-label="Client"><SelectValue placeholder="Choose client"/></SelectTrigger><SelectContent>{clients.map(c=><SelectItem key={c.id} value={c.id}>{c.legal_name}</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-1"><Label htmlFor="rec-desc">Service description</Label><Input id="rec-desc" value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></div>
            <div className="grid grid-cols-2 gap-3"><div><Label htmlFor="rec-amount">Net amount (£)</Label><Input id="rec-amount" inputMode="decimal" value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})}/></div><div><Label htmlFor="rec-vat">VAT (%)</Label><Input id="rec-vat" inputMode="decimal" value={form.vatRate} onChange={e=>setForm({...form,vatRate:e.target.value})}/></div></div>
            <div className="space-y-1"><Label>Frequency</Label><Select value={form.frequency} onValueChange={frequency=>setForm({...form,frequency})}><SelectTrigger aria-label="Frequency"><SelectValue/></SelectTrigger><SelectContent>{["monthly","quarterly","annually"].map(v=><SelectItem key={v} value={v}>{v}</SelectItem>)}</SelectContent></Select></div>
            <div><Label htmlFor="rec-date">Proposed first issue date</Label><Input id="rec-date" type="date" value={form.startDate} onChange={e=>setForm({...form,startDate:e.target.value})}/></div>
            <p className="text-sm">Gross per issue: {preview?money(preview.total_pence):"—"}</p><p className="text-xs text-muted-foreground">Saved inactive. No invoice or payment is generated.</p>
          </div>
          <DialogFooter><Button variant="outline" disabled={save.isPending} onClick={()=>setOpen(false)}>Cancel</Button><Button disabled={!canDraft||!preview||save.isPending} onClick={()=>save.mutate()}>Save inactive template</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </CardContent>
  </Card>;
}
