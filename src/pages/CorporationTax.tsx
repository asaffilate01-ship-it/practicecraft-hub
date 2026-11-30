import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useWorkspaceNavigation } from "@/hooks/useWorkspaceNavigation";
import { usePermissions } from "@/hooks/usePermissions";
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
import { FileText, Send, Calculator, CheckCircle2, Clock, AlertTriangle, PoundSterling, Plus, Pencil, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { WorkspacePageHeader } from "@/components/layout/WorkspacePageHeader";
import { useNavigate } from "react-router-dom";
import { accountsWorkspaceLink } from "@/lib/bookkeepingHandoff";
import { buildCt600Period } from "@/lib/ct600Preparation";

const statusConfig: Record<string, { label: string; variant: "default" | "secondary" | "outline" | "destructive"; icon: typeof Clock }> = {
  not_started: { label: "Not Started", variant: "outline", icon: Clock },
  in_progress: { label: "In Progress", variant: "secondary", icon: Calculator },
  review: { label: "Under Review", variant: "default", icon: FileText },
  approved: { label: "Approved", variant: "default", icon: CheckCircle2 },
  submitted: { label: "Legacy submission", variant: "default", icon: Send },
  overdue: { label: "Overdue", variant: "destructive", icon: AlertTriangle },
};

export default function CorporationTax() {
  const { can } = usePermissions();
  const nav = useWorkspaceNavigation();
  const { tenantId, user, loading } = nav;
  const allowed = !!tenantId && !!user && !loading && nav.hasWorkspace("/corporation-tax");
  const canEdit = allowed && can("accounts", "prepare");
  const { selectedClientId } = useClientContext();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [showNewPeriod, setShowNewPeriod] = useState(false);
  const [newPeriodStart, setNewPeriodStart] = useState("");
  const [newPeriodEnd, setNewPeriodEnd] = useState("");
  const [newPeriodClientId, setNewPeriodClientId] = useState("");
  const [newPeriodStandard, setNewPeriodStandard] = useState("FRS 102 1A");

  useEffect(() => { setShowNewPeriod(false); setNewPeriodClientId(selectedClientId || ""); setNewPeriodStart(""); setNewPeriodEnd(""); setNewPeriodStandard("FRS 102 1A"); }, [tenantId, user?.id, selectedClientId, nav.access.role]);

  const { data: periodData, isLoading, isError, refetch } = useQuery({
    queryKey: ["ct-periods", tenantId, user?.id, nav.access.role, selectedClientId, allowed],
    queryFn: async () => {
      let q = supabase
        .from("accounts_periods")
        .select("id,client_id,period_start,period_end,filing_deadline,status,ct600_status,updated_at,clients!inner(legal_name,company_number)", { count: "exact" })
        .eq("clients.entity_type", "ltd")
        .eq("clients.tenant_id", tenantId!)
        .eq("tenant_id", tenantId!)
        .in("period_type", ["ct600", "annual"])
        .order("filing_deadline", { ascending: true });
      if (selectedClientId) q = q.eq("client_id", selectedClientId);
      const { data, error, count } = await q.limit(200);
      if (error) throw error;
      if (!data || count == null) throw new Error("Period coverage unavailable");
      return { rows: data, count };
    },
    enabled: allowed,
  });

  const periods = !isError ? periodData?.rows ?? [] : [];
  const { data: clients = [], isError: clientsError, isSuccess: clientsReady } = useQuery({
    queryKey: ["clients-ltd", tenantId, user?.id, nav.access.role, selectedClientId, canEdit],
    queryFn: async () => {
      let q = supabase.from("clients").select("id, legal_name, company_number", {count:"exact"}).eq("tenant_id", tenantId!).eq("status", "active").eq("entity_type", "ltd");
      if (selectedClientId) q=q.eq("id",selectedClientId);
      const {data,error,count}=await q.order("legal_name");
      if(error)throw error;
      if(!data||count!==data.length)throw new Error("Company options incomplete. Select a client first.");
      return data;
    },
    enabled: canEdit,
  });
  const createPeriod = useMutation({
    mutationFn: async () => {
      if (!canEdit || !tenantId || clientsError || !clientsReady || !clients.some(client => client.id === newPeriodClientId) || (selectedClientId && selectedClientId !== newPeriodClientId)) throw new Error("Choose an authorised company in the current workspace");
      const payload=buildCt600Period({tenantId,clientId:newPeriodClientId,start:newPeriodStart,end:newPeriodEnd,standard:newPeriodStandard});
      const { data: existing, error: lookupError } = await supabase.from("accounts_periods").select("id").eq("tenant_id",tenantId).eq("client_id",newPeriodClientId).in("period_type",["ct600","annual"]).eq("period_start",newPeriodStart).eq("period_end",newPeriodEnd).limit(1);
      if(lookupError)throw new Error("Could not verify existing accounting periods. Retry after checking records.");
      if(existing?.length)throw new Error("An accounting period with these dates already exists. Open the existing period.");
      const { error } = await supabase.from("accounts_periods").insert(payload);
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["ct-periods"] });
      void queryClient.invalidateQueries({ queryKey: ["accounts-periods"] });
      void queryClient.invalidateQueries({ queryKey: ["practice-operations"] });
      setShowNewPeriod(false);
      setNewPeriodStart("");setNewPeriodEnd("");
      toast.success("CT600 preparation period created");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (!allowed) return <p role="status">{loading ? "Checking corporation tax access…" : "Corporation tax workspace unavailable."}</p>;
  const inProgress = periods.filter((p: any) => p.ct600_status === "in_progress").length;
  const awaitingFiling = periods.filter((p: any) => p.ct600_status === "approved").length;
  const filed = periods.filter((p: any) => p.ct600_status === "submitted").length;
  const count = (value: number) => allowed && !isLoading && !isError ? String(value) : "—";

  return (
    <div className="space-y-6">
      <WorkspacePageHeader eyebrow="Company tax" title="Corporation Tax" description="CT600 preparation, tax computation, review, iXBRL package and filing evidence." actions={<Button className="gap-1.5" disabled={!canEdit || !clientsReady || clientsError} onClick={() => setShowNewPeriod(true)}>
          <Plus className="w-4 h-4" /> New CT600 Period
        </Button>} />

      <Card className="border-warning/30 bg-warning/5"><CardContent className="flex items-start gap-2 pt-4 text-sm"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" /><p>Preparation only: TaxLounge does not yet generate or file a valid CT600 with accounts and computation iXBRL. Any existing “filed” status is a legacy workflow record and must be checked against an HMRC receipt.</p></CardContent></Card>

      {isError && <div role="alert" className="rounded-xl border border-destructive/40 p-4 text-sm">Corporation Tax data unavailable. <Button variant="outline" onClick={() => void refetch()}>Retry</Button></div>}
      <p className="text-sm text-muted-foreground">Tax liability is not calculated in this overview. Counts cover loaded periods only; confirm statutory deadlines independently.</p>
      {periodData && !isError && <p role="status" className="text-sm text-muted-foreground">Showing {periods.length} of {periodData.count} recorded company periods.</p>}
      {canEdit && clientsError && <p role="alert" className="text-destructive text-sm">Company selection unavailable. Select a client or reload before creating a period.</p>}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KPICard title="Loaded Periods" value={count(periods.length)} change="Loaded periods" changeType="neutral" icon={FileText} iconColor="bg-muted" />
        <KPICard title="In Progress" value={count(inProgress)} change="Being prepared" changeType={inProgress > 0 ? "negative" : "positive"} icon={Calculator} iconColor="bg-warning/10" />
        <KPICard title="Awaiting Filing" value={count(awaitingFiling)} change="Internal approval; filing not verified" changeType="neutral" icon={Send} iconColor="bg-[hsl(var(--info))]/10" />
        <KPICard title="Legacy filed status" value={count(filed)} change="Verify against HMRC receipt" changeType="neutral" icon={CheckCircle2} iconColor="bg-[hsl(var(--success))]/10" />
      </div>

      {allowed && !isError && !isLoading && <Tabs defaultValue="active">
        <TabsList>
          <TabsTrigger value="active">Active ({periods.filter((p: any) => p.ct600_status !== "submitted").length})</TabsTrigger>
          <TabsTrigger value="filed">Legacy submissions ({count(filed)})</TabsTrigger>
        </TabsList>

        <TabsContent value="active">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Active CT600 Periods</CardTitle>
              <CardDescription>Corporation tax returns in preparation — click to open in the Accounts Wizard</CardDescription>
            </CardHeader>
            <CardContent>
              {isError ? <p role="alert" className="p-4">Periods unavailable.</p> : isLoading ? (
                <div className="flex justify-center py-12">
                  <div className="animate-spin w-6 h-6 border-2 border-primary border-t-transparent rounded-full" />
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Company</TableHead>
                      <TableHead>Co. Number</TableHead>
                      <TableHead>Period</TableHead>
                      <TableHead>Filing Deadline</TableHead>
                      <TableHead>CT600 Status</TableHead>
                      <TableHead>Accounts Status</TableHead>
                      <TableHead className="w-24">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {periods.filter((p: any) => p.ct600_status !== "submitted").map((p: any) => {
                      const client = p.clients as any;
                      const sc = statusConfig[p.ct600_status] || statusConfig.not_started;
                      const Icon = sc.icon;
                      return (
                        <TableRow key={p.id} className="cursor-pointer hover:bg-muted/50" onClick={() => navigate(accountsWorkspaceLink(p.client_id, p.id))}>
                          <TableCell className="font-medium">{client?.legal_name ?? "—"}</TableCell>
                          <TableCell className="text-muted-foreground font-mono text-xs">{client?.company_number ?? "—"}</TableCell>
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
                            <Button variant="ghost" size="sm" className="gap-1" onClick={(e) => { e.stopPropagation(); navigate(accountsWorkspaceLink(p.client_id, p.id)); }}>
                              <Pencil className="w-3 h-3" /> Open <ArrowRight className="w-3 h-3" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                    {periods.filter((p: any) => p.ct600_status !== "submitted").length === 0 && (
                      <TableRow>
                        <TableCell colSpan={7} className="text-center text-muted-foreground py-12">
                          No active CT600 periods. Click "New CT600 Period" to create one.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="filed">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Legacy CT600 submission records</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Company</TableHead>
                    <TableHead>Period</TableHead>
                    <TableHead>Record updated</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {periods.filter((p: any) => p.ct600_status === "submitted").map((p: any) => {
                    const client = p.clients as any;
                    return (
                      <TableRow key={p.id}>
                        <TableCell className="font-medium">{client?.legal_name ?? "—"}</TableCell>
                        <TableCell>{p.period_start} — {p.period_end}</TableCell>
                        <TableCell>{p.updated_at?.slice(0, 10)}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className="gap-1">
                            <CheckCircle2 className="w-3 h-3" /> Unverified
                          </Badge>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  {periods.filter((p: any) => p.ct600_status === "submitted").length === 0 && (
                    <TableRow>
                      <TableCell colSpan={4} className="text-center text-muted-foreground py-12">
                        No legacy submission records in this view.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>}

      {/* New Period Dialog */}
      <Dialog open={showNewPeriod} onOpenChange={setShowNewPeriod}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create CT600 Period</DialogTitle>
            <p className="text-sm text-muted-foreground">A filing deadline will need independent verification before use.</p>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Company</Label>
              <Select value={newPeriodClientId} onValueChange={setNewPeriodClientId}>
                <SelectTrigger><SelectValue placeholder="Select company" /></SelectTrigger>
                <SelectContent>
                  {clients.filter(c => !selectedClientId || c.id === selectedClientId).map((c: any) => (
                    <SelectItem key={c.id} value={c.id}>{c.legal_name} {c.company_number ? `(${c.company_number})` : ""}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Period Start</Label>
                <Input type="date" value={newPeriodStart} onChange={(e) => setNewPeriodStart(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Period End</Label>
                <Input type="date" value={newPeriodEnd} onChange={(e) => setNewPeriodEnd(e.target.value)} />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Accounts Standard</Label>
              <Select value={newPeriodStandard} onValueChange={setNewPeriodStandard}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="FRS 102 1A">FRS 102 Section 1A (Small)</SelectItem>
                  <SelectItem value="FRS 105">FRS 105 (Micro)</SelectItem>
                  <SelectItem value="FRS 102">FRS 102 (Full)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button className="w-full" onClick={() => createPeriod.mutate()} disabled={!canEdit || !clientsReady || clientsError || createPeriod.isPending || !newPeriodClientId || !newPeriodStart || !newPeriodEnd}>
              Create Period
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
