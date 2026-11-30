import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { usePermissions } from "@/hooks/usePermissions";
import { useWorkspaceNavigation } from "@/hooks/useWorkspaceNavigation";
import { useClientContext } from "@/contexts/ClientContext";
import { buildItsaQuarterlyDraft, buildItsaDeclarationDraft, previewItsaProfit } from "@/lib/itsaPreparation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertTriangle, CalendarClock, FileCheck, FileText, Plus, TrendingUp, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { WorkspacePageHeader } from "@/components/layout/WorkspacePageHeader";

const statusColors: Record<string, string> = {
  open: "bg-amber-500/10 text-amber-700 border-amber-200",
  fulfilled: "bg-emerald-500/10 text-emerald-700 border-emerald-200",
  overdue: "bg-destructive/10 text-destructive border-destructive/20",
  draft: "bg-muted text-muted-foreground",
  ready: "bg-blue-500/10 text-blue-700 border-blue-200",
  submitted: "bg-muted text-muted-foreground",
  accepted: "bg-muted text-muted-foreground",
  rejected: "bg-destructive/10 text-destructive border-destructive/20",
};

const fmt = (pence: number) => `£${(pence / 100).toLocaleString("en-GB", { minimumFractionDigits: 2 })}`;

export default function ItsaWorkbench() {
  const { can } = usePermissions();
  const nav=useWorkspaceNavigation();
  const {tenantId,user}=nav;
  const {selectedClientId}=useClientContext();
  const allowed=!!tenantId&&!!user&&!nav.loading&&nav.hasWorkspace("/itsa");
  const mayPrepare=allowed&&can("accounts","prepare");
  const scope=[tenantId,user?.id,nav.access.role,selectedClientId,allowed];
  const queryClient = useQueryClient();
  const [tab, setTab] = useState("obligations");
  const [showCreateUpdate, setShowCreateUpdate] = useState(false);
  const [showCreateDeclaration, setShowCreateDeclaration] = useState(false);
  const [updateForm, setUpdateForm] = useState({
    client_id: "", obligation_id: "", update_type: "quarterly",
    income: "", expenses: "",
  });
  const [declForm, setDeclForm] = useState({
    client_id: "", tax_year: "2026-27",
    total_income: "", total_deductions: "", total_tax_due: "",
  });

  useEffect(()=>{
    setShowCreateUpdate(false);setShowCreateDeclaration(false);
    setUpdateForm({client_id:selectedClientId||"",obligation_id:"",update_type:"quarterly",income:"",expenses:""});
    setDeclForm({client_id:selectedClientId||"",tax_year:"2026-27",total_income:"",total_deductions:"",total_tax_due:""});
  },[tenantId,user?.id,nav.access.role,selectedClientId,mayPrepare]);
  const clientQuery=useQuery({
    queryKey:["clients-itsa",...scope,mayPrepare],enabled:mayPrepare,
    queryFn:async()=>{
      let q=supabase.from("clients").select("id,legal_name",{count:"exact"}).eq("tenant_id",tenantId!).eq("status","active");
      if(selectedClientId)q=q.eq("id",selectedClientId);
      const {data,error,count}=await q.order("legal_name");
      if(error)throw error;
      if(!data||count!==data.length)throw new Error("Incomplete client options");
      return data;
    }
  });
  const obligationQuery=useQuery({
    queryKey:["itsa-obligations",...scope],enabled:allowed,
    queryFn:async()=>{
      let q=supabase.from("itsa_obligations").select("id,client_id,period_start,period_end,obligation_type,due_date,status,clients!inner(legal_name)",{count:"exact"}).eq("tenant_id",tenantId!).eq("clients.tenant_id",tenantId!);
      if(selectedClientId)q=q.eq("client_id",selectedClientId);
      const {data,error,count}=await q.order("due_date",{ascending:true});
      if(error)throw error;
      if(!data||count!==data.length)throw new Error("Incomplete obligations");
      return data;
    }
  });
  const updateQuery=useQuery({
    queryKey:["itsa-updates",...scope],enabled:allowed,
    queryFn:async()=>{
      let q=supabase.from("itsa_updates").select("id,client_id,obligation_id,update_type,total_income_pence,total_expenses_pence,net_profit_pence,status,clients!inner(legal_name),itsa_obligations(period_start,period_end)",{count:"exact"}).eq("tenant_id",tenantId!).eq("clients.tenant_id",tenantId!);
      if(selectedClientId)q=q.eq("client_id",selectedClientId);
      const {data,error,count}=await q.order("created_at",{ascending:false});
      if(error)throw error;
      if(!data||count!==data.length)throw new Error("Incomplete updates");
      return data;
    }
  });
  const declarationQuery=useQuery({
    queryKey:["itsa-declarations",...scope],enabled:allowed,
    queryFn:async()=>{
      let q=supabase.from("itsa_final_declarations").select("id,client_id,tax_year,total_income_pence,total_deductions_pence,total_tax_due_pence,status,clients!inner(legal_name)",{count:"exact"}).eq("tenant_id",tenantId!).eq("clients.tenant_id",tenantId!);
      if(selectedClientId)q=q.eq("client_id",selectedClientId);
      const {data,error,count}=await q.order("tax_year",{ascending:false});
      if(error)throw error;
      if(!data||count!==data.length)throw new Error("Incomplete declarations");
      return data;
    }
  });
  const clients=clientQuery.isError?[]:clientQuery.data??[];
  const obligations=obligationQuery.isError?[]:obligationQuery.data??[];
  const updates=updateQuery.isError?[]:updateQuery.data??[];
  const declarations=declarationQuery.isError?[]:declarationQuery.data??[];
  const incomplete=obligationQuery.isError||updateQuery.isError||declarationQuery.isError;
  const pending=obligationQuery.isPending||updateQuery.isPending||declarationQuery.isPending;
  const count=(n:number)=>incomplete||pending?"—":n;
  const openObligations=obligations.filter(o=>o.status==="open").length;
  const submittedUpdates=updates.filter(u=>u.status==="submitted").length;
  const clientObligations=obligations.filter(o=>o.client_id===updateForm.client_id&&o.status==="open"&&o.obligation_type==="quarterly");
  const canDraft=mayPrepare&&clientQuery.isSuccess&&!clientQuery.isError&&!incomplete&&!pending;
  const requireClient=(id:string)=>{
    if(!canDraft||!tenantId||!clients.some(c=>c.id===id)||(selectedClientId&&selectedClientId!==id))throw new Error("Choose an authorised client with complete records");
  };
  const createUpdate=useMutation({
    mutationFn:async()=>{
      requireClient(updateForm.client_id);
      const {data:obligation,error}=await supabase.from("itsa_obligations").select("id,client_id,status,obligation_type").eq("tenant_id",tenantId!).eq("client_id",updateForm.client_id).eq("id",updateForm.obligation_id).single();
      if(error||!obligation)throw new Error("Open quarterly obligation unavailable");
      const payload=buildItsaQuarterlyDraft(tenantId!,updateForm,obligation);
      const {data:existing,error:lookupError}=await supabase.from("itsa_updates").select("id").eq("tenant_id",tenantId!).eq("client_id",payload.client_id).eq("obligation_id",payload.obligation_id).limit(1);
      if(lookupError||!existing)throw new Error("Cannot verify existing drafts");
      if(existing.length)throw new Error("An update already exists for this obligation");
      const {error:insertError}=await supabase.from("itsa_updates").insert(payload);
      if(insertError)throw insertError;
    },
    onSuccess:()=>{void queryClient.invalidateQueries({queryKey:["itsa-updates"]});setShowCreateUpdate(false);setUpdateForm({client_id:selectedClientId||"",obligation_id:"",update_type:"quarterly",income:"",expenses:""});toast.success("Quarterly preparation draft recorded");},
    onError:(error:Error)=>toast.error(error.message),
  });
  const createDeclaration=useMutation({
    mutationFn:async()=>{
      requireClient(declForm.client_id);
      const payload=buildItsaDeclarationDraft(tenantId!,declForm);
      const {data:existing,error}=await supabase.from("itsa_final_declarations").select("id").eq("tenant_id",tenantId!).eq("client_id",payload.client_id).eq("tax_year",payload.tax_year).limit(1);
      if(error||!existing)throw new Error("Cannot verify existing declarations");
      if(existing.length)throw new Error("A declaration already exists for this tax year");
      const {error:insertError}=await supabase.from("itsa_final_declarations").insert(payload);
      if(insertError)throw insertError;
    },
    onSuccess:()=>{void queryClient.invalidateQueries({queryKey:["itsa-declarations"]});setShowCreateDeclaration(false);setDeclForm({client_id:selectedClientId||"",tax_year:"2026-27",total_income:"",total_deductions:"",total_tax_due:""});toast.success("Declaration preparation draft recorded");},
    onError:(error:Error)=>toast.error(error.message),
  });
  if(!allowed)return <p role="status">{nav.loading?"Checking tax access…":"Income Tax workspace unavailable."}</p>;
  return (
    <div className="space-y-6">
      <WorkspacePageHeader eyebrow="Digital tax workflow" title="MTD for Income Tax" icon={TrendingUp} description="Review recorded obligations and prepare local quarterly and declaration drafts." />

      <Card className="border-warning/30 bg-warning/5"><CardContent className="flex items-start gap-2 pt-4 text-sm"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" /><p>Local preparation only. Amounts are manually entered, not calculated tax or a validated submission payload. Recorded statuses do not prove HMRC acceptance. Readiness transitions are unavailable pending controlled evidence review.</p></CardContent></Card>

      {incomplete&&<p role="alert" className="text-destructive">Tax records incomplete. Counts and draft creation are unavailable until records can be refreshed.</p>}
      {pending&&<p role="status">Loading tax records…</p>}
      {mayPrepare&&clientQuery.isError&&<p role="alert">Client options incomplete.</p>}
      <Button variant="outline" onClick={()=>{void obligationQuery.refetch();void updateQuery.refetch();void declarationQuery.refetch();if(mayPrepare)void clientQuery.refetch();}}>Refresh recorded tax data</Button>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card><CardContent className="pt-4"><div className="text-xs text-muted-foreground uppercase tracking-wide">Open Obligations</div><div className="text-2xl font-bold mt-1">{count(openObligations)}</div></CardContent></Card>
        <Card><CardContent className="pt-4"><div className="text-xs text-muted-foreground uppercase tracking-wide">Legacy submitted status</div><div className="text-2xl font-bold mt-1">{count(submittedUpdates)}</div></CardContent></Card>
        <Card><CardContent className="pt-4"><div className="text-xs text-muted-foreground uppercase tracking-wide">Final Declarations</div><div className="text-2xl font-bold mt-1">{count(declarations.length)}</div></CardContent></Card>
        <Card><CardContent className="pt-4"><div className="text-xs text-muted-foreground uppercase tracking-wide">Clients</div><div className="text-2xl font-bold mt-1">{count(new Set(obligations.map(o=>o.client_id)).size)}</div></CardContent></Card>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="obligations" className="gap-1"><CalendarClock className="w-3.5 h-3.5" /> Obligations</TabsTrigger>
          <TabsTrigger value="updates" className="gap-1"><FileText className="w-3.5 h-3.5" /> Quarterly Updates</TabsTrigger>
          <TabsTrigger value="declarations" className="gap-1"><FileCheck className="w-3.5 h-3.5" /> Final Declarations</TabsTrigger>
        </TabsList>

        <TabsContent value="obligations" className="space-y-4">
          <Card>
            <CardHeader className="flex-row items-center justify-between pb-2">
              <CardTitle className="text-base">ITSA Obligations</CardTitle>
              <p className="text-xs text-muted-foreground">HMRC import unavailable</p>
            </CardHeader>
            <CardContent>
              {obligationQuery.isError||obligationQuery.isPending ? <p>Obligation records unavailable.</p> : obligations.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  <CalendarClock className="w-10 h-10 mx-auto mb-3 opacity-30" />
                  <p className="font-medium">No ITSA obligations</p>
                  <p className="text-sm mt-1">No recorded obligations returned. HMRC import is not connected.</p>
                </div>
              ) : (
                <Table>
                  <TableHeader><TableRow>
                    <TableHead>Client</TableHead><TableHead>Period</TableHead>
                    <TableHead>Type</TableHead><TableHead>Due Date</TableHead><TableHead>Status</TableHead>
                  </TableRow></TableHeader>
                  <TableBody>
                    {obligations.map((o: any) => (
                      <TableRow key={o.id}>
                        <TableCell className="font-medium">{(o.clients as any)?.legal_name}</TableCell>
                        <TableCell className="text-sm">{o.period_start} → {o.period_end}</TableCell>
                        <TableCell className="capitalize">{o.obligation_type}</TableCell>
                        <TableCell>{o.due_date}</TableCell>
                        <TableCell><Badge variant="outline" className={statusColors[o.status] || ""}>Recorded: {o.status}</Badge></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="updates" className="space-y-4">
          <Card>
            <CardHeader className="flex-row items-center justify-between pb-2">
              <CardTitle className="text-base">Quarterly Updates</CardTitle>
              <Button size="sm" disabled={!canDraft} onClick={() => setShowCreateUpdate(true)}>
                <Plus className="w-4 h-4 mr-1" /> Create Update
              </Button>
            </CardHeader>
            <CardContent>
              {updateQuery.isError||updateQuery.isPending ? <p>Update records unavailable.</p> : updates.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  <FileText className="w-10 h-10 mx-auto mb-3 opacity-30" />
                  <p className="font-medium">No quarterly updates</p>
                  <p className="text-sm mt-1">Local preparation drafts only; no automatic bookkeeping import or HMRC submission.</p>
                </div>
              ) : (
                <Table>
                  <TableHeader><TableRow>
                    <TableHead>Client</TableHead><TableHead>Period</TableHead><TableHead>Type</TableHead>
                    <TableHead className="text-right">Income</TableHead><TableHead className="text-right">Expenses</TableHead>
                    <TableHead className="text-right">Net Profit</TableHead><TableHead>Status</TableHead>
                  </TableRow></TableHeader>
                  <TableBody>
                    {updates.map((u: any) => (
                      <TableRow key={u.id}>
                        <TableCell className="font-medium">{(u.clients as any)?.legal_name}</TableCell>
                        <TableCell className="text-sm">
                          {(u.itsa_obligations as any)?.period_start} → {(u.itsa_obligations as any)?.period_end}
                        </TableCell>
                        <TableCell className="capitalize">{u.update_type}</TableCell>
                        <TableCell className="text-right font-mono">{fmt(u.total_income_pence)}</TableCell>
                        <TableCell className="text-right font-mono">{fmt(u.total_expenses_pence)}</TableCell>
                        <TableCell className="text-right font-mono font-medium">{fmt(u.net_profit_pence)}</TableCell>
                        <TableCell><Badge variant="outline" className={statusColors[u.status] || ""}>Recorded: {u.status}</Badge></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="declarations" className="space-y-4">
          <Card>
            <CardHeader className="flex-row items-center justify-between pb-2">
              <CardTitle className="text-base">Final Declarations</CardTitle>
              <Button size="sm" disabled={!canDraft} onClick={() => setShowCreateDeclaration(true)}>
                <Plus className="w-4 h-4 mr-1" /> Create Declaration
              </Button>
            </CardHeader>
            <CardContent>
              {declarationQuery.isError||declarationQuery.isPending ? <p>Declaration records unavailable.</p> : declarations.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  <FileCheck className="w-10 h-10 mx-auto mb-3 opacity-30" />
                  <p className="font-medium">No final declarations</p>
                  <p className="text-sm mt-1">Local declaration preparation only; no HMRC filing or calculation.</p>
                </div>
              ) : (
                <Table>
                  <TableHeader><TableRow>
                    <TableHead>Client</TableHead><TableHead>Tax Year</TableHead>
                    <TableHead className="text-right">Total Income</TableHead><TableHead className="text-right">Deductions</TableHead>
                    <TableHead className="text-right">Tax Due</TableHead><TableHead>Status</TableHead>
                  </TableRow></TableHeader>
                  <TableBody>
                    {declarations.map((d: any) => (
                      <TableRow key={d.id}>
                        <TableCell className="font-medium">{(d.clients as any)?.legal_name}</TableCell>
                        <TableCell>{d.tax_year}</TableCell>
                        <TableCell className="text-right font-mono">{fmt(d.total_income_pence)}</TableCell>
                        <TableCell className="text-right font-mono">{fmt(d.total_deductions_pence)}</TableCell>
                        <TableCell className="text-right font-mono font-medium">{fmt(d.total_tax_due_pence)}</TableCell>
                        <TableCell><Badge variant="outline" className={statusColors[d.status] || ""}>Recorded: {d.status}</Badge></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Create Quarterly Update */}
      <Dialog open={showCreateUpdate} onOpenChange={setShowCreateUpdate}>
        <DialogContent>
          <DialogHeader><DialogTitle>Create Quarterly Update</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Client *</Label>
              <Select value={updateForm.client_id} onValueChange={(v) => setUpdateForm({ ...updateForm, client_id: v, obligation_id: "" })}>
                <SelectTrigger><SelectValue placeholder="Select client" /></SelectTrigger>
                <SelectContent>{clients.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.legal_name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            {clientObligations.length > 0 && (
              <div className="space-y-2">
                <Label>Open quarterly obligation (required)</Label>
                <Select value={updateForm.obligation_id} onValueChange={(v) => setUpdateForm({ ...updateForm, obligation_id: v })}>
                  <SelectTrigger><SelectValue placeholder="Link to obligation…" /></SelectTrigger>
                  <SelectContent>{clientObligations.map((o: any) => <SelectItem key={o.id} value={o.id}>{o.period_start} → {o.period_end} (due {o.due_date})</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-2">
              <Label>Update Type</Label>
              <Select value={updateForm.update_type} onValueChange={(v) => setUpdateForm({ ...updateForm, update_type: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="quarterly">Quarterly Update</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Total Income (£)</Label>
                <Input type="number" step="0.01" value={updateForm.income} onChange={(e) => setUpdateForm({ ...updateForm, income: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label>Total Expenses (£)</Label>
                <Input type="number" step="0.01" value={updateForm.expenses} onChange={(e) => setUpdateForm({ ...updateForm, expenses: e.target.value })} />
              </div>
            </div>
            <div className="border rounded-lg p-3 bg-muted/50">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Net Profit</span>
                <span className="font-mono font-bold">{previewItsaProfit(updateForm.income,updateForm.expenses)}</span>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreateUpdate(false)}>Cancel</Button>
            <Button onClick={() => createUpdate.mutate()} disabled={!canDraft || !updateForm.client_id || !updateForm.obligation_id || createUpdate.isPending}>
              {createUpdate.isPending ? "Creating…" : "Create Update"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create Final Declaration */}
      <Dialog open={showCreateDeclaration} onOpenChange={setShowCreateDeclaration}>
        <DialogContent>
          <DialogHeader><DialogTitle>Create Final Declaration</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Client *</Label>
              <Select value={declForm.client_id} onValueChange={(v) => setDeclForm({ ...declForm, client_id: v })}>
                <SelectTrigger><SelectValue placeholder="Select client" /></SelectTrigger>
                <SelectContent>{clients.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.legal_name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Tax Year</Label>
              <Select value={declForm.tax_year} onValueChange={(v) => setDeclForm({ ...declForm, tax_year: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="2026-27">2026-27</SelectItem>
                  <SelectItem value="2025-26">2025-26</SelectItem>
                  <SelectItem value="2024-25">2024-25</SelectItem>
                  <SelectItem value="2023-24">2023-24</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-3">
              <div className="space-y-2"><Label>Total Income (£)</Label><Input type="number" step="0.01" value={declForm.total_income} onChange={(e) => setDeclForm({ ...declForm, total_income: e.target.value })} /></div>
              <div className="space-y-2"><Label>Total Deductions (£)</Label><Input type="number" step="0.01" value={declForm.total_deductions} onChange={(e) => setDeclForm({ ...declForm, total_deductions: e.target.value })} /></div>
              <div className="space-y-2"><Label>Total Tax Due (£)</Label><Input type="number" step="0.01" value={declForm.total_tax_due} onChange={(e) => setDeclForm({ ...declForm, total_tax_due: e.target.value })} /></div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreateDeclaration(false)}>Cancel</Button>
            <Button onClick={() => createDeclaration.mutate()} disabled={!canDraft || !declForm.client_id || createDeclaration.isPending}>
              {createDeclaration.isPending ? "Creating…" : "Create Declaration"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
