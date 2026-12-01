import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useWorkspaceNavigation } from "@/hooks/useWorkspaceNavigation";
import { useClientContext } from "@/contexts/ClientContext";
import { londonAccountingDate } from "@/lib/bookkeepingHandoff";
import { calculateBillingLine, calculateBillingDraft, validateBillingDates, billingSummary } from "@/lib/billingIntegrity";
import { Link } from "react-router-dom";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Plus, Trash2, Eye, CreditCard, Banknote } from "lucide-react";
import { toast } from "sonner";
import { WorkspacePageHeader } from "@/components/layout/WorkspacePageHeader";

const statusColors: Record<string, string> = {
  draft: "bg-muted text-muted-foreground",
  sent: "bg-info text-info-foreground",
  paid: "bg-success text-success-foreground",
  overdue: "bg-destructive text-destructive-foreground",
  cancelled: "bg-muted text-muted-foreground",
};

export default function Billing() {
  const queryClient = useQueryClient();
  const nav=useWorkspaceNavigation();
  const {tenantId,user}=nav;
  const {selectedClientId}=useClientContext();
  const allowed=!!tenantId&&!!user&&!nav.loading&&nav.hasWorkspace("/billing");
  const canEdit=allowed&&nav.access.can("billing","edit");
  const [uncertain,setUncertain]=useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [viewInvoiceId,setViewInvoiceId]=useState<string|null>(null);
  const [form, setForm] = useState({
    client_id: "", invoice_number: "", issue_date: londonAccountingDate(), due_date: "", notes: "",
  });
  const [lines, setLines] = useState<{ description: string; quantity: string; unit_price: string; vat_rate: string }[]>([
    { description: "", quantity: "1", unit_price: "", vat_rate: "20" },
  ]);

  useEffect(()=>{
    setShowCreate(false);setViewInvoiceId(null);setUncertain(false);
    setForm({client_id:selectedClientId||"",invoice_number:"",issue_date:londonAccountingDate(),due_date:"",notes:""});
    setLines([{description:"",quantity:"1",unit_price:"",vat_rate:"20"}]);
  },[tenantId,user?.id,nav.access.role,selectedClientId,canEdit]);
  const invoiceQ=useQuery({
    queryKey:["invoices",tenantId,user?.id,nav.access.role,selectedClientId,allowed],
    enabled:allowed,
    queryFn:async()=>{
      let q=supabase.from("invoices").select("id,client_id,invoice_number,issue_date,due_date,total,amount_paid,status,clients(legal_name)",{count:"exact"}).eq("tenant_id",tenantId!);
      if(selectedClientId)q=q.eq("client_id",selectedClientId);
      const {data,error,count}=await q.order("issue_date",{ascending:false}).limit(500);
      if(error||!data||count==null)throw new Error("Invoice records unavailable");
      return {rows:data,count};
    }
  });
  const invoices=allowed&&invoiceQ.isSuccess&&!invoiceQ.isError?invoiceQ.data.rows:[];
  const isLoading=invoiceQ.isLoading;
  const clientQ=useQuery({
    queryKey:["billing-client-options",tenantId,user?.id,nav.access.role,selectedClientId,canEdit],
    enabled:canEdit,
    queryFn:async()=>{
      let q=supabase.from("clients").select("id,legal_name",{count:"exact"}).eq("tenant_id",tenantId!).eq("status","active");
      if(selectedClientId)q=q.eq("id",selectedClientId);
      const {data,error,count}=await q.order("legal_name");
      if(error||!data||count!==data.length)throw new Error("Complete client options unavailable");
      return data;
    }
  });
  const clients=clientQ.isSuccess&&!clientQ.isError?clientQ.data:[];
  const viewInvoice=invoices.find(i=>i.id===viewInvoiceId);
  const detailQ=useQuery({
    queryKey:["billing-invoice-lines",tenantId,user?.id,nav.access.role,selectedClientId,viewInvoiceId,allowed],
    enabled:allowed&&!!viewInvoice,
    queryFn:async()=>{
      const {data,error,count}=await supabase.from("invoice_lines").select("id,description,quantity,unit_price,vat_rate,line_total",{count:"exact"}).eq("invoice_id",viewInvoice!.id).limit(100);
      if(error||!data||count!==data.length)throw new Error("Complete invoice lines unavailable");
      return data;
    }
  });
  const complete=invoiceQ.isSuccess&&!invoiceQ.isError&&invoiceQ.data.count===invoices.length;
  const summary=(()=>{if(!complete)return null;try{return billingSummary(invoices,londonAccountingDate());}catch{return null;}})();
  const draft=(()=>{try{return {data:calculateBillingDraft(lines),error:""};}catch(e){return {data:null,error:(e as Error).message};}})();
  const money=(pence:number|null|undefined)=>pence==null?"—":new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"}).format(pence/100);
  const calcLine=(line:typeof lines[number])=>{try{return money(calculateBillingLine(line).netPence);}catch{return "—";}};
  const createInvoice=useMutation({
    mutationFn:async()=>{
      if(!canEdit||!tenantId||!user||uncertain||!clientQ.isSuccess||clientQ.isError||invoiceQ.isError||!clients.some(c=>c.id===form.client_id)||(selectedClientId&&selectedClientId!==form.client_id))throw new Error("Choose an authorised client and refresh billing records");
      const number=form.invoice_number.trim();
      if(!number||number.length>80)throw new Error("Enter an invoice number");
      validateBillingDates(form.issue_date,form.due_date);
      const calculated=calculateBillingDraft(lines);
      const {data:existing,error:lookupError}=await supabase.from("invoices").select("id").eq("tenant_id",tenantId).eq("invoice_number",number).limit(1);
      if(lookupError||!existing)throw new Error("Invoice number check unavailable");
      if(existing.length)throw new Error("Invoice number already exists");
      const identity=await supabase.auth.getUser();
      if(identity.error||identity.data.user?.id!==user.id)throw new Error("Your session changed");
      const {data:inv,error:invError}=await supabase.from("invoices").insert({tenant_id:tenantId,client_id:form.client_id,invoice_number:number,issue_date:form.issue_date,due_date:form.due_date||null,subtotal:calculated.subtotal,vat_amount:calculated.vatAmount,total:calculated.total,notes:form.notes.trim()||null,status:"draft",amount_paid:0}).select("id").single();
      if(invError||!inv){setUncertain(true);throw new Error("Invoice draft save not confirmed. Inspect billing records before retrying.");}
      const {error:linesError}=await supabase.from("invoice_lines").insert(calculated.items.map(({description,quantity,unit_price,vat_rate,line_total})=>({invoice_id:inv.id,description,quantity,unit_price,vat_rate,line_total})));
      if(linesError){setUncertain(true);throw new Error("Draft header saved but lines not confirmed. Inspect the original invoice before retrying.");}
    },
    onSuccess:()=>{void queryClient.invalidateQueries({queryKey:["invoices"]});setShowCreate(false);setForm({client_id:selectedClientId||"",invoice_number:"",issue_date:londonAccountingDate(),due_date:"",notes:""});setLines([{description:"",quantity:"1",unit_price:"",vat_rate:"20"}]);toast.success("Invoice draft recorded; not sent");},
    onError:(error:Error)=>{void queryClient.invalidateQueries({queryKey:["invoices"]});toast.error(error.message);}
  });

  const addLine = () => setLines([...lines, { description: "", quantity: "1", unit_price: "", vat_rate: "20" }]);
  const removeLine = (i: number) => setLines(lines.filter((_, idx) => idx !== i));
  const updateLine = (i: number, field: string, value: string) => {
    const updated = [...lines];
    (updated[i] as any)[field] = value;
    setLines(updated);
  };

  if(!allowed)return <p role="status">{nav.loading?"Checking billing access…":"Billing workspace unavailable."}</p>;
  return (
    <div className="space-y-6">
      <WorkspacePageHeader eyebrow="Fees and collections" title="Billing" icon={CreditCard} description="Prepare invoice drafts and review recorded collections with client-specific access." actions={<Button className="gap-2" disabled={!canEdit||uncertain||!clientQ.isSuccess||clientQ.isError||invoiceQ.isError} onClick={() => { setForm({...form,client_id:selectedClientId||"",invoice_number:""}); setShowCreate(true); }}><Plus className="h-4 w-4" /> New Invoice</Button>} />

      {invoiceQ.isError&&<p role="alert">Billing records unavailable. <Button variant="outline" onClick={()=>void invoiceQ.refetch()}>Retry</Button></p>}
      {uncertain&&<div role="alert" className="rounded-lg border p-4 text-sm">A draft save was not confirmed. Inspect billing records before retrying. <Button variant="outline" onClick={async()=>{const result=await invoiceQ.refetch();if(result.isSuccess){setUncertain(false);setShowCreate(false);}}}>Refresh records</Button></div>}
      {invoiceQ.isSuccess&&!invoiceQ.isError&&<p className="text-sm text-muted-foreground">Showing {invoices.length} of {invoiceQ.data.count} recorded invoices. {summary?"Totals are recorded amounts, not verified bank settlement.":"Summary unavailable: incomplete or inconsistent records."}</p>}
      <Tabs defaultValue="invoices">
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="invoices">Invoices</TabsTrigger>
          <TabsTrigger value="recurring">Recurring</TabsTrigger>
          <TabsTrigger value="dunning">Collections</TabsTrigger>
          <TabsTrigger value="subscription">Subscription</TabsTrigger>
        </TabsList>

        <TabsContent value="subscription" className="mt-4">
          <Card><CardContent className="p-4 text-sm space-y-3"><p>Subscription plan and checkout require a verified practice entitlement record. This workspace no longer assumes the Starter plan.</p>{nav.hasWorkspace("/settings")&&<Button asChild variant="outline"><Link to="/settings">Open practice settings</Link></Button>}</CardContent></Card>
        </TabsContent>

        <TabsContent value="recurring" className="mt-4">
          <Card><CardContent className="p-4 text-sm">Recurring invoice automation is unavailable in this workspace pending scoped template and scheduler verification. Existing templates are preserved.</CardContent></Card>
        </TabsContent>

        <TabsContent value="dunning" className="mt-4">
          <Card><CardContent className="space-y-3 p-4"><h2 className="font-semibold">Collections review</h2><p className="text-sm text-muted-foreground">Read-only recorded balances. Reminder delivery and manual payment confirmation require separate verified workflows.</p>{!summary?<p>Complete valid invoice totals unavailable.</p>:<p>Overdue recorded balance: {money(summary.overdue)}</p>}{invoices.filter(i=>["sent","overdue"].includes(i.status)&&i.due_date&&i.due_date<londonAccountingDate()&&i.amount_paid<i.total).map(i=><div key={i.id} className="flex flex-wrap justify-between gap-2 rounded-lg border p-3 text-sm"><span>{i.invoice_number} · {i.clients?.legal_name||"Client unavailable"}</span><Button variant="outline" size="sm" onClick={()=>setViewInvoiceId(i.id)}>Review invoice</Button></div>)}</CardContent></Card>
        </TabsContent>

        <TabsContent value="invoices" className="mt-4 space-y-4">
          {/* Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card className="p-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1"><Banknote className="w-4 h-4" /> Outstanding</div>
              <p className="text-2xl font-bold font-mono">
                {money(summary?.outstanding)}
              </p>
            </Card>
            <Card className="p-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1"><CreditCard className="w-4 h-4" /> Recorded receipts</div>
              <p className="text-2xl font-bold font-mono">
                {money(summary?.received)}
              </p>
            </Card>
            <Card className="p-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1"><Banknote className="w-4 h-4" /> Overdue</div>
              <p className="text-2xl font-bold font-mono text-destructive">
                {money(summary?.overdue)}
              </p>
            </Card>
          </div>

          <Card>
            <CardContent className="pt-6">
              {invoiceQ.isError ? <p role="alert">Invoice list unavailable.</p> : isLoading ? (
                <p className="text-center text-muted-foreground py-8">Loading...</p>
              ) : invoices.length === 0 ? (
                <p className="text-center text-muted-foreground py-8">No invoices yet.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Invoice #</TableHead>
                      <TableHead>Client</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Due</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="w-10"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {invoices.map((inv: any) => (
                      <TableRow key={inv.id}>
                        <TableCell className="font-mono text-sm font-medium">{inv.invoice_number}</TableCell>
                        <TableCell>{inv.clients?.legal_name || "—"}</TableCell>
                        <TableCell className="text-sm">{new Date(inv.issue_date).toLocaleDateString("en-GB")}</TableCell>
                        <TableCell className="text-sm">{inv.due_date ? new Date(inv.due_date).toLocaleDateString("en-GB") : "—"}</TableCell>
                        <TableCell className="text-right font-mono">£{Number(inv.total).toFixed(2)}</TableCell>
                        <TableCell><Badge className={statusColors[inv.status]}>{inv.status}</Badge></TableCell>
                        <TableCell>
                          <Button variant="ghost" size="icon" className="h-7 w-7" aria-label={"Review invoice "+inv.invoice_number} onClick={() => setViewInvoiceId(inv.id)}>
                            <Eye className="w-3.5 h-3.5" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Create Invoice Dialog */}
      <Dialog open={showCreate&&canEdit} onOpenChange={open=>{if(!createInvoice.isPending)setShowCreate(open);}}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>New Invoice Draft</DialogTitle></DialogHeader>
          <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Invoice Number *</Label>
                <Input value={form.invoice_number} onChange={(e) => setForm({ ...form, invoice_number: e.target.value })} placeholder="Enter your practice’s invoice number" />
              </div>
              <div className="space-y-2">
                <Label>Client</Label>
                <Select value={form.client_id} onValueChange={(v) => setForm({ ...form, client_id: v })}>
                  <SelectTrigger><SelectValue placeholder="Select client" /></SelectTrigger>
                  <SelectContent>
                    {clients.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.legal_name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Issue Date *</Label>
                <Input type="date" value={form.issue_date} onChange={(e) => setForm({ ...form, issue_date: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label>Due Date</Label>
                <Input type="date" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Line Items</Label>
                <Button variant="ghost" size="sm" onClick={addLine}><Plus className="w-3.5 h-3.5 mr-1" /> Add Line</Button>
              </div>
              <div className="border rounded-lg overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Description</TableHead>
                      <TableHead className="w-20">Qty</TableHead>
                      <TableHead className="w-28">Price (£)</TableHead>
                      <TableHead className="w-20">VAT %</TableHead>
                      <TableHead className="w-28 text-right">Total</TableHead>
                      <TableHead className="w-10"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lines.map((line, i) => (
                      <TableRow key={i}>
                        <TableCell><Input className="h-8" value={line.description} onChange={(e) => updateLine(i, "description", e.target.value)} placeholder="Service description" /></TableCell>
                        <TableCell><Input className="h-8 font-mono" value={line.quantity} onChange={(e) => updateLine(i, "quantity", e.target.value)} /></TableCell>
                        <TableCell><Input className="h-8 font-mono" value={line.unit_price} onChange={(e) => updateLine(i, "unit_price", e.target.value)} placeholder="0.00" /></TableCell>
                        <TableCell><Input className="h-8 font-mono" value={line.vat_rate} onChange={(e) => updateLine(i, "vat_rate", e.target.value)} /></TableCell>
                        <TableCell className="text-right font-mono text-sm">{calcLine(line)}</TableCell>
                        <TableCell>
                          {lines.length > 1 && (
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => removeLine(i)}><Trash2 className="w-3 h-3" /></Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="flex justify-end">
                <div className="text-sm space-y-1 text-right">
                  <div><span className="text-muted-foreground">Subtotal:</span> <span className="font-mono ml-2">{money(draft.data?Math.round(draft.data.subtotal*100):null)}</span></div>
                  <div><span className="text-muted-foreground">VAT:</span> <span className="font-mono ml-2">{money(draft.data?Math.round(draft.data.vatAmount*100):null)}</span></div>
                  <div className="font-bold text-base"><span>Total:</span> <span className="font-mono ml-2">{money(draft.data?Math.round(draft.data.total*100):null)}</span></div>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Notes</Label>
              <Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Payment terms, bank details..." rows={2} />
            </div>
          </div>
          {draft.error&&<p role="status" className="text-sm text-muted-foreground">{draft.error}</p>}
          <DialogFooter>
            <Button variant="outline" disabled={createInvoice.isPending} onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button onClick={() => createInvoice.mutate()} disabled={!canEdit||uncertain||!draft.data||!form.client_id||!form.invoice_number.trim()||createInvoice.isPending}>
              {createInvoice.isPending ? "Saving..." : "Save draft"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View Invoice Dialog */}
      <Dialog open={!!viewInvoice} onOpenChange={(open) => { if (!open) setViewInvoiceId(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Invoice {viewInvoice?.invoice_number}</DialogTitle></DialogHeader>
          {viewInvoice && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div><span className="text-muted-foreground">Client:</span> <span className="font-medium ml-1">{viewInvoice.clients?.legal_name || "—"}</span></div>
                <div><span className="text-muted-foreground">Status:</span> <Badge className={`ml-1 ${statusColors[viewInvoice.status]}`}>{viewInvoice.status}</Badge></div>
                <div><span className="text-muted-foreground">Issued:</span> <span className="font-medium ml-1">{new Date(viewInvoice.issue_date).toLocaleDateString("en-GB")}</span></div>
                <div><span className="text-muted-foreground">Due:</span> <span className="font-medium ml-1">{viewInvoice.due_date ? new Date(viewInvoice.due_date).toLocaleDateString("en-GB") : "—"}</span></div>
              </div>

              {detailQ.isSuccess&&!detailQ.isError&&detailQ.data.length > 0 && (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Description</TableHead>
                      <TableHead className="text-right">Qty</TableHead>
                      <TableHead className="text-right">Price</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {detailQ.data.map((l: any) => (
                      <TableRow key={l.id}>
                        <TableCell className="text-sm">{l.description}</TableCell>
                        <TableCell className="text-right font-mono text-sm">{l.quantity}</TableCell>
                        <TableCell className="text-right font-mono text-sm">£{Number(l.unit_price).toFixed(2)}</TableCell>
                        <TableCell className="text-right font-mono text-sm">£{Number(l.line_total).toFixed(2)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}

              <div className="text-right text-lg font-bold font-mono">Total: £{Number(viewInvoice.total).toFixed(2)}</div>
              {Number(viewInvoice.amount_paid) > 0 && Number(viewInvoice.amount_paid) < Number(viewInvoice.total) && (
                <div className="text-right text-sm text-muted-foreground">
                  Paid: £{Number(viewInvoice.amount_paid).toFixed(2)} · Outstanding: £{(Number(viewInvoice.total) - Number(viewInvoice.amount_paid)).toFixed(2)}
                </div>
              )}

              {detailQ.isError&&<p role="alert">Invoice lines unavailable or incomplete.</p>}
              {detailQ.isLoading&&<p role="status">Loading invoice lines…</p>}
              <p className="text-sm text-muted-foreground">Recorded invoice status only. Sending, payment links and payment confirmation are unavailable here until delivery and settlement controls are verified.</p>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
