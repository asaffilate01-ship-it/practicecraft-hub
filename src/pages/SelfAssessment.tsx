import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { usePermissions } from "@/hooks/usePermissions";
import { useWorkspaceNavigation } from "@/hooks/useWorkspaceNavigation";
import { accountsWorkspaceLink } from "@/lib/bookkeepingHandoff";
import { buildSelfAssessmentPeriod, selfAssessmentForm } from "@/lib/selfAssessmentPreparation";
import { useClientContext } from "@/contexts/ClientContext";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DueDatePill } from "@/components/ui/due-date-pill";
import { KPICard } from "@/components/dashboard/KPICard";
import { FileText, Send, Calculator, CheckCircle2, Clock, AlertTriangle, Plus, Pencil, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { WorkspacePageHeader } from "@/components/layout/WorkspacePageHeader";
import { useNavigate } from "react-router-dom";

const SA_FORMS = [
  { code: "SA100", label: "Individual", entityTypes: ["sole_trader"] },
  { code: "SA800", label: "Partnership", entityTypes: ["partnership"] },
  { code: "SA900", label: "Trust & Estate", entityTypes: ["trust"] },
];

const statusConfig: Record<string, { label: string; variant: "default" | "secondary" | "outline" | "destructive"; icon: typeof Clock }> = {
  not_started: { label: "Not Started", variant: "outline", icon: Clock },
  in_progress: { label: "In Progress", variant: "secondary", icon: Calculator },
  review: { label: "Under Review", variant: "default", icon: FileText },
  approved: { label: "Approved", variant: "default", icon: CheckCircle2 },
  submitted: { label: "Submitted", variant: "default", icon: Send },
  overdue: { label: "Overdue", variant: "destructive", icon: AlertTriangle },
};

export default function SelfAssessment() {
  const { can } = usePermissions();
  const nav=useWorkspaceNavigation();
  const {tenantId,user,loading}=nav;
  const allowed = !!tenantId && !!user && !loading && nav.hasWorkspace("/self-assessment");
  const mayPrepare = allowed && can("accounts", "prepare");
  const { selectedClientId } = useClientContext();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [filterForm, setFilterForm] = useState("all");
  const [showNewPeriod, setShowNewPeriod] = useState(false);
  const [newPeriodClientId, setNewPeriodClientId] = useState("");
  const [newPeriodType, setNewPeriodType] = useState("sa100");
  const [newTaxYearStart, setNewTaxYearStart] = useState("");
  const [newTaxYearEnd, setNewTaxYearEnd] = useState("");

  useEffect(()=>{setShowNewPeriod(false);setNewPeriodClientId("");setNewPeriodType("sa100");setNewTaxYearStart("");setNewTaxYearEnd("");setFilterForm("all");},[tenantId,user?.id,nav.access.role,selectedClientId,mayPrepare]);
  const { data: periodData, isLoading, isError, isSuccess, refetch } = useQuery({
    queryKey: ["sa-periods", tenantId, user?.id, nav.access.role, selectedClientId, allowed],
    queryFn: async () => {
      let q = supabase
        .from("accounts_periods")
        .select("id,client_id,period_start,period_end,period_type,filing_deadline,sa_status,status,updated_at,clients!inner(legal_name,entity_type)",{count:"exact"})
        .eq("clients.tenant_id",tenantId!)
        .eq("tenant_id", tenantId!)
        .in("period_type", ["sa100", "sa800", "sa900"])
        .order("filing_deadline", { ascending: true });
      if (selectedClientId) q = q.eq("client_id", selectedClientId);
      const { data, error, count } = await q.limit(200);
      if (error) throw error;
      if (!data || count==null) throw new Error("Return coverage unavailable");
      return {rows:data,count};
    },
    enabled: allowed,
  });

  const periods=isError?[]:periodData?.rows??[];
  const {data:clients=[],isError:clientsError,isSuccess:clientsReady}=useQuery({
    queryKey:["clients-sa",tenantId,user?.id,nav.access.role,selectedClientId,mayPrepare],
    queryFn:async()=>{
      let q=supabase.from("clients").select("id,legal_name,entity_type",{count:"exact"}).eq("tenant_id",tenantId!).eq("status","active").in("entity_type",["sole_trader","partnership","trust"]);
      if(selectedClientId)q=q.eq("id",selectedClientId);
      const {data,error,count}=await q.order("legal_name");
      if(error)throw error;
      if(!data||count!==data.length)throw new Error("Incomplete client options");
      return data;
    },
    enabled:mayPrepare,
  });
  const chooseClient=(id:string)=>{
    setNewPeriodClientId(id);
    const client=clients.find(c=>c.id===id);
    setNewPeriodType(client?selfAssessmentForm(client.entity_type)??"sa100":"sa100");
  };
  const createPeriod=useMutation({
    mutationFn:async()=>{
      const client=clients.find(c=>c.id===newPeriodClientId);
      if(!mayPrepare||!tenantId||clientsError||!clientsReady||!client||(selectedClientId&&client.id!==selectedClientId))throw new Error("Choose an authorised client");
      const payload=buildSelfAssessmentPeriod({tenantId,clientId:client.id,entityType:client.entity_type,form:newPeriodType,start:newTaxYearStart,end:newTaxYearEnd});
      const {data:existing,error:lookupError}=await supabase.from("accounts_periods").select("id").eq("tenant_id",tenantId).eq("client_id",client.id).eq("period_type",payload.period_type).eq("period_start",payload.period_start).eq("period_end",payload.period_end).limit(1);
      if(lookupError||!existing)throw new Error("Cannot verify existing return periods");
      if(existing.length)throw new Error("A return for this client, form and tax year already exists");
      const {error}=await supabase.from("accounts_periods").insert(payload);
      if(error)throw error;
    },
    onSuccess:()=>{
      void queryClient.invalidateQueries({queryKey:["sa-periods"]});
      void queryClient.invalidateQueries({queryKey:["accounts-periods"]});
      void queryClient.invalidateQueries({queryKey:["practice-operations"]});
      setShowNewPeriod(false);setNewTaxYearStart("");setNewTaxYearEnd("");
      toast.success("Self Assessment preparation period created");
    },
    onError:(err:Error)=>toast.error(err.message),
  });
  const count = (n: number) => allowed && isSuccess && !isError ? n : "—";
  const filtered = filterForm === "all"
    ? periods
    : periods.filter((p: any) => p.period_type === filterForm.toLowerCase());

  const inProgress = filtered.filter((p: any) => p.sa_status === "in_progress").length;
  const submitted = filtered.filter((p: any) => p.sa_status === "submitted").length;

  if (!allowed) return <Card><CardContent className="p-6" role="status">{loading ? "Checking tax workspace access…" : "Self Assessment access unavailable."}</CardContent></Card>;
  return (
    <div className="space-y-6">
      <WorkspacePageHeader eyebrow="Personal and partnership tax" title="Self Assessment" description="SA100, SA800 and SA900 preparation with review, approval and submission evidence." actions={<>
          <Select value={filterForm} onValueChange={setFilterForm}>
            <SelectTrigger className="w-[160px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Forms</SelectItem>
              {SA_FORMS.map((f) => (
                <SelectItem key={f.code} value={f.code}>{f.code} — {f.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button className="gap-1.5" disabled={!mayPrepare || !clientsReady || clientsError} onClick={() => { chooseClient(selectedClientId || ""); setShowNewPeriod(true); }}>
            <Plus className="w-4 h-4" /> New SA Return
          </Button>
        </>} />

      <Card className="border-warning/30 bg-warning/5"><CardContent className="flex items-start gap-2 pt-4 text-sm"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" /><p>Preparation only: TaxLounge does not yet generate or file current-year Self Assessment returns. Any existing “submitted” status is a legacy workflow record and must be checked against an HMRC receipt.</p></CardContent></Card>

      {isError && <div role="alert" className="rounded border p-3">Tax records unavailable. <Button variant="outline" onClick={() => void refetch()}>Retry</Button></div>}
      <p className="text-xs text-muted-foreground">Counts cover loaded return records only. Confirm filing deadlines individually; a new record does not assign an assumed deadline.</p>
      {periodData&&!isError&&<p role="status" className="text-sm text-muted-foreground">Showing {periods.length} of {periodData.count} recorded returns before the form filter.</p>}
      {mayPrepare&&clientsError&&<p role="alert" className="text-destructive text-sm">Client selection unavailable. Select a client or refresh before creating a return.</p>}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KPICard title="Loaded Returns" value={count(filtered.length)} change="Current form filter" changeType="neutral" icon={FileText} iconColor="bg-muted" />
        <KPICard title="In Progress" value={count(inProgress)} change="Being prepared" changeType={inProgress > 0 ? "negative" : "positive"} icon={Calculator} iconColor="bg-warning/10" />
        <KPICard title="Deadline review" value="Required" change="Check return-specific dates" changeType="neutral" icon={Clock} iconColor="bg-[hsl(var(--info))]/10" />
        <KPICard title="Legacy submitted status" value={count(submitted)} change="Verify against HMRC receipt" changeType="neutral" icon={CheckCircle2} iconColor="bg-[hsl(var(--success))]/10" />
      </div>

      {!isError && <Tabs defaultValue="active">
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="active">Active ({filtered.filter((p: any) => p.sa_status !== "submitted").length})</TabsTrigger>
          <TabsTrigger value="submitted">Legacy submitted ({submitted})</TabsTrigger>
        </TabsList>

        <TabsContent value="active">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Active Returns</CardTitle>
              <CardDescription>Returns awaiting preparation or submission — click to open in the Accounts Wizard</CardDescription>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="flex justify-center py-12">
                  <div className="animate-spin w-6 h-6 border-2 border-primary border-t-transparent rounded-full" />
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Client</TableHead>
                      <TableHead>Form</TableHead>
                      <TableHead>Tax Year</TableHead>
                      <TableHead>Filing Deadline</TableHead>
                      <TableHead>SA Status</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="w-24">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.filter((p: any) => p.sa_status !== "submitted").map((p: any) => {
                      const client = p.clients as any;
                      const sc = statusConfig[p.sa_status] || statusConfig.not_started;
                      const Icon = sc.icon;
                      return (
                        <TableRow key={p.id} className="cursor-pointer hover:bg-muted/50" onClick={() => navigate(accountsWorkspaceLink(p.client_id,p.id))}>
                          <TableCell className="font-medium">{client?.legal_name ?? "—"}</TableCell>
                          <TableCell>
                            <Badge variant="outline">{p.period_type?.toUpperCase()}</Badge>
                          </TableCell>
                          <TableCell className="text-sm">{p.period_start} — {p.period_end}</TableCell>
                          <TableCell>
                            {p.filing_deadline ? <DueDatePill dueDate={p.filing_deadline} /> : "—"}
                          </TableCell>
                          <TableCell>
                            <Badge variant={sc.variant} className="gap-1">
                              <Icon className="w-3 h-3" /> {sc.label}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Badge variant={p.status === "completed" ? "default" : "secondary"}>
                              {p.status}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Button variant="ghost" size="sm" className="gap-1" onClick={(e) => { e.stopPropagation(); navigate(accountsWorkspaceLink(p.client_id,p.id)); }}>
                              <Pencil className="w-3 h-3" /> Open <ArrowRight className="w-3 h-3" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                    {filtered.filter((p: any) => p.sa_status !== "submitted").length === 0 && (
                      <TableRow>
                        <TableCell colSpan={7} className="text-center text-muted-foreground py-12">
                          {selectedClientId ? "No active SA returns for this client." : "No active SA returns. Click \"New SA Return\" to get started."}
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="submitted">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Legacy submission records</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Client</TableHead>
                    <TableHead>Form</TableHead>
                    <TableHead>Tax Year</TableHead>
                    <TableHead>Last updated</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.filter((p: any) => p.sa_status === "submitted").map((p: any) => {
                    const client = p.clients as any;
                    return (
                      <TableRow key={p.id}>
                        <TableCell className="font-medium">{client?.legal_name ?? "—"}</TableCell>
                        <TableCell><Badge variant="outline">{p.period_type?.toUpperCase()}</Badge></TableCell>
                        <TableCell>{p.period_start} — {p.period_end}</TableCell>
                        <TableCell>{p.updated_at?.slice(0, 10)}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className="gap-1">
                            <CheckCircle2 className="w-3 h-3" /> Legacy status
                          </Badge>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  {filtered.filter((p: any) => p.sa_status === "submitted").length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center text-muted-foreground py-12">
                        No legacy submission records.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>}

      {/* New SA Period Dialog */}
      <Dialog open={showNewPeriod} onOpenChange={setShowNewPeriod}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Self Assessment Preparation Period</DialogTitle>
            <p className="text-sm text-muted-foreground">Local tax preparation record only. The existing accounts framework field is not a determination of the appropriate statutory reporting framework. Verify the tax year and filing deadline independently.</p>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Client</Label>
              <Select value={newPeriodClientId} onValueChange={chooseClient}>
                <SelectTrigger><SelectValue placeholder="Select client" /></SelectTrigger>
                <SelectContent>
                  {clients.map((c: any) => (
                    <SelectItem key={c.id} value={c.id}>{c.legal_name} ({c.entity_type})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Form Type</Label>
              <p className="rounded-lg border bg-muted/30 p-3 text-sm">{newPeriodClientId ? newPeriodType.toUpperCase() : "Select a client to determine the supported form."}</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Tax Year Start</Label>
                <Input type="date" value={newTaxYearStart} onChange={(e) => setNewTaxYearStart(e.target.value)} placeholder="e.g. 2024-04-06" />
              </div>
              <div className="space-y-2">
                <Label>Tax Year End</Label>
                <Input type="date" value={newTaxYearEnd} onChange={(e) => setNewTaxYearEnd(e.target.value)} placeholder="e.g. 2025-04-05" />
              </div>
            </div>
            <Button className="w-full" onClick={() => createPeriod.mutate()} disabled={!mayPrepare || !clientsReady || clientsError || createPeriod.isPending || !newPeriodClientId || !newTaxYearStart || !newTaxYearEnd}>
              Create Return
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
