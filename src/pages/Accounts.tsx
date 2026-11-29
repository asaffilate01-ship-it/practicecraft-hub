import { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { usePermissions } from "@/hooks/usePermissions";
import { useClientContext } from "@/contexts/ClientContext";
import { Link, useSearchParams } from "react-router-dom";
import { WorkspacePageHeader } from "@/components/layout/WorkspacePageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { KPICard } from "@/components/dashboard/KPICard";
import { DueDatePill } from "@/components/ui/due-date-pill";
import { AccountsProductionWizard } from "@/components/accounts/AccountsProductionWizard";
import {
  Search, Plus, BookOpen, Calculator, CheckCircle2,
  AlertTriangle, PlayCircle,
} from "lucide-react";
import { toast } from "sonner";

const statusVariant = (s: string) => {
  if (s === "filed" || s === "submitted") return "default" as const;
  if (s === "overdue") return "destructive" as const;
  return "secondary" as const;
};

export default function AccountsPage() {
  const { user } = useAuth();
  const { tenantId, userKind, loading, can } = usePermissions();
  const allowed = !!user && !!tenantId && !loading && userKind === "staff" && can("accounts", "view");
  const mayPrepare = allowed && can("accounts", "prepare");
  const { selectedClientId, selectedClientName } = useClientContext();
  const [params, setParams] = useSearchParams();
  const requestedPeriod = params.get("period");
  const requestedClient = params.get("client");
  const clientFilter = selectedClientId || requestedClient || null;
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [showNewPeriod, setShowNewPeriod] = useState(false);
  const [openPeriodId, setOpenPeriodId] = useState<string | null>(requestedPeriod);

  const [newClientId, setNewClientId] = useState("");
  const [newPeriodStart, setNewPeriodStart] = useState("");
  const [newPeriodEnd, setNewPeriodEnd] = useState("");
  const [newDeadline, setNewDeadline] = useState("");
  const [newStandard, setNewStandard] = useState("FRS 102 Section 1A");
  const [newPeriodType, setNewPeriodType] = useState("annual");

  const { data: periods = [], isLoading, isError, isSuccess, refetch } = useQuery({
    queryKey: ["accounts-periods", tenantId, user?.id, clientFilter, allowed],
    queryFn: async () => {
      let q = supabase.from("accounts_periods").select("*, clients(legal_name, entity_type, company_number, utr)").eq("tenant_id", tenantId!);
      if (clientFilter) q = q.eq("client_id", clientFilter);
      const { data, error } = await q.order("filing_deadline", { ascending: true }).limit(250);
      if (error) throw error;
      return data;
    },
    enabled: allowed,
  });

  const { data: clients = [], isError: clientsError } = useQuery({
    queryKey: ["accounts-client-options", tenantId, user?.id, clientFilter, allowed],
    queryFn: async () => {
      let q = supabase.from("clients").select("id, legal_name, entity_type").eq("tenant_id", tenantId!).eq("status", "active");
      if (clientFilter) q = q.eq("id", clientFilter);
      const { data, error } = await q.order("legal_name");
      if (error) throw error;
      return data;
    },
    enabled: allowed,
  });

  const createPeriod = useMutation({
    mutationFn: async () => {
      if (!mayPrepare || !tenantId || clientsError || !clients.some(c => c.id === newClientId) || (clientFilter && clientFilter !== newClientId)) throw new Error("Choose an authorised client");
      const date = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v;
      if (!date(newPeriodStart) || !date(newPeriodEnd) || newPeriodStart > newPeriodEnd || (newDeadline && (!date(newDeadline) || newDeadline < newPeriodEnd))) throw new Error("Check the period dates and recorded filing deadline");
      const { error } = await supabase.from("accounts_periods").insert({
        tenant_id: tenantId,
        client_id: newClientId,
        period_start: newPeriodStart,
        period_end: newPeriodEnd,
        filing_deadline: newDeadline || null,
        accounts_standard: newStandard,
        period_type: newPeriodType,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["accounts-periods"] });
      setShowNewPeriod(false);
      toast.success("Accounting period created");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  useEffect(() => { setOpenPeriodId(requestedPeriod); }, [requestedPeriod, clientFilter, tenantId, user?.id]);
  const wizardPeriod = allowed && isSuccess && !isError ? periods.find(p => p.id === openPeriodId) : undefined;
  const openWizard = (id: string, client: string) => { setOpenPeriodId(id); setParams({ period: id, client }); };
  const closeWizard = () => { setOpenPeriodId(null); setParams(clientFilter ? { client: clientFilter } : {}); void queryClient.invalidateQueries({ queryKey: ["accounts-periods"] }); };
  const count = (n: number) => allowed && isSuccess && !isError ? n : "—";

  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
  const openPeriods = periods.filter((p: any) => ["open", "in_progress", "review"].includes(p.status)).length;
  const overduePeriods = periods.filter((p: any) => p.filing_deadline && p.filing_deadline < today && !["filed", "submitted"].includes(p.status)).length;
  const ct600Pending = periods.filter((p: any) => p.ct600_status === "in_progress").length;
  const saPending = periods.filter((p: any) => p.sa_status === "in_progress").length;
  const filedPeriods = periods.filter((p: any) => p.status === "filed").length;

  const ctPeriods = periods.filter((p: any) => p.clients?.entity_type === "ltd" && p.ct600_status !== "not_applicable");
  const saPeriods = periods.filter((p: any) => ["sole_trader", "partnership"].includes(p.clients?.entity_type) && p.sa_status !== "not_applicable");

  const filtered = useMemo(() => {
    return periods.filter((p: any) => {
      const matchSearch = !search || (p.clients?.legal_name || "").toLowerCase().includes(search.toLowerCase());
      const matchStatus = statusFilter === "all" || p.status === statusFilter;
      return matchSearch && matchStatus;
    });
  }, [periods, search, statusFilter]);

  // If wizard is open, show it full-page
  if (!allowed) return <Card><CardContent className="p-6" role="status">{loading ? "Checking accounts permissions…" : "Accounts access unavailable."}</CardContent></Card>;
  if (wizardPeriod) {
    return (
      <AccountsProductionWizard
        key={`${tenantId}:${user?.id}:${wizardPeriod.id}`}
        period={wizardPeriod}
        initialStep={params.get("step") === "tb" ? "tb" : undefined}
        onClose={closeWizard}
      />
    );
  }

  const PeriodTable = ({ data, showCt = true, showSa = true }: { data: any[]; showCt?: boolean; showSa?: boolean }) => (
    <Table className="min-w-[920px]">
      <TableHeader>
        <TableRow>
          <TableHead>Client</TableHead>
          <TableHead>Period</TableHead>
          <TableHead>Standard</TableHead>
          <TableHead>Filing Deadline</TableHead>
          {showCt && <TableHead>CT600</TableHead>}
          {showSa && <TableHead>SA100</TableHead>}
          <TableHead>Status</TableHead>
          <TableHead>Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {data.map((p: any) => (
          <TableRow key={p.id} className="cursor-pointer hover:bg-muted/50" onClick={() => openWizard(p.id, p.client_id)}>
            <TableCell>
              <div>
                <p className="text-sm font-medium">{p.clients?.legal_name || "—"}</p>
                <p className="text-xs text-muted-foreground capitalize">{p.clients?.entity_type || ""}{p.clients?.utr ? ` · UTR: ${p.clients.utr}` : ""}</p>
              </div>
            </TableCell>
            <TableCell className="text-sm">
              {new Date(p.period_start).toLocaleDateString("en-GB", { month: "short", year: "numeric" })} – {new Date(p.period_end).toLocaleDateString("en-GB", { month: "short", year: "numeric" })}
            </TableCell>
            <TableCell className="text-xs">{p.accounts_standard}</TableCell>
            <TableCell>
              {p.filing_deadline ? <DueDatePill dueDate={p.filing_deadline} /> : <span className="text-xs text-muted-foreground">—</span>}
            </TableCell>
            {showCt && <TableCell><Badge variant="outline" className="text-[10px] capitalize">{p.ct600_status.replace("_", " ")}</Badge></TableCell>}
            {showSa && <TableCell><Badge variant="outline" className="text-[10px] capitalize">{p.sa_status.replace("_", " ")}</Badge></TableCell>}
            <TableCell><Badge variant={statusVariant(p.status)} className="text-xs capitalize">{p.status.replace("_", " ")}</Badge></TableCell>
            <TableCell>
              <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
                <Button variant="default" size="sm" className="gap-1 text-xs" onClick={() => openWizard(p.id, p.client_id)}>
                  <PlayCircle className="w-3.5 h-3.5" /> Open Wizard
                </Button>
                <Button variant="outline" size="sm" asChild><Link to={`/review-centre?client=${p.client_id}&period=${p.id}`}>Evidence & checks</Link></Button>
              </div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-serif text-3xl font-semibold tracking-tight md:text-4xl">Accounts Production</h1>
          <p className="text-sm text-muted-foreground">Prepare accounts, trial balances, workpapers and tax drafts. Approval and filing are separate controls.</p>
        </div>
        <Button className="min-h-11 gap-1.5 sm:min-h-9" disabled={!mayPrepare || clientsError} onClick={() => { setNewClientId(clientFilter ?? ""); setShowNewPeriod(true); }}>
          <Plus className="w-3.5 h-3.5" /> New Period
        </Button>
      </div>

      <Card><CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm"><div>{clientFilter ? `Client scope: ${selectedClientName || clients[0]?.legal_name || "Selected client"}` : "Practice-wide accounting periods"}<p className="text-xs text-muted-foreground">Counts cover up to 250 visible periods, not verified filing acceptance.</p></div>{clientFilter && <Button variant="outline" asChild><Link to={`/review-centre?client=${clientFilter}`}>Review client evidence</Link></Button>}</CardContent></Card>
      {isError && <div role="alert" className="rounded border p-3">Periods unavailable. <Button variant="outline" onClick={() => void refetch()}>Retry</Button></div>}
      {openPeriodId && isSuccess && !isError && !wizardPeriod && <p role="alert" className="text-sm">Requested period is not visible in the current client scope. Choose an authorised period below.</p>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <KPICard title="Open Periods" value={count(openPeriods)} change="In progress" changeType={openPeriods ? "negative" : "positive"} icon={BookOpen} iconColor="bg-primary/10" />
        <KPICard title="Overdue" value={count(overduePeriods)} change="Past filing deadline" changeType={overduePeriods ? "negative" : "positive"} icon={AlertTriangle} iconColor="bg-destructive/10" />
        <KPICard title="CT600 In Progress" value={count(ct600Pending)} change="Corporation tax" changeType="neutral" icon={Calculator} iconColor="bg-[hsl(var(--warning))]/10" />
        <KPICard title="SA In Progress" value={count(saPending)} change="Self Assessment" changeType="neutral" icon={Calculator} iconColor="bg-[hsl(var(--info))]/10" />
        <KPICard title="Legacy filed records" value={count(filedPeriods)} change="Verify receipt independently" changeType="neutral" icon={CheckCircle2} iconColor="bg-[hsl(var(--success))]/10" />
      </div>

      {!isError && <Tabs defaultValue="all">
        <TabsList className="w-full justify-start overflow-x-auto rounded-xl bg-card p-1 sm:w-auto">
          <TabsTrigger value="all">All Periods ({periods.length})</TabsTrigger>
          <TabsTrigger value="ct600">Corporation Tax ({ctPeriods.length})</TabsTrigger>
          <TabsTrigger value="sa">Self Assessment ({saPeriods.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="all" className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input placeholder="Search by client..." className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[160px]"><SelectValue placeholder="All statuses" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="open">Open</SelectItem>
                <SelectItem value="in_progress">In Progress</SelectItem>
                <SelectItem value="review">Under Review</SelectItem>
                <SelectItem value="filed">Filed</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Card className="workspace-panel overflow-hidden">
            <CardContent className="overflow-x-auto pt-4">
              {isLoading ? (
                <div className="space-y-3 py-6">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-10 rounded bg-muted animate-pulse" />)}</div>
              ) : filtered.length === 0 ? (
                <div className="py-12 text-center text-muted-foreground">
                  <BookOpen className="w-8 h-8 mx-auto mb-2 opacity-40" />
                  <p className="text-sm">No accounting periods found.</p>
                </div>
              ) : (
                <PeriodTable data={filtered} />
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="ct600" className="mt-4">
          <Card className="workspace-panel overflow-hidden">
            <CardContent className="overflow-x-auto pt-4">
              {ctPeriods.length === 0 ? (
                <div className="py-12 text-center text-muted-foreground">
                  <Calculator className="w-8 h-8 mx-auto mb-2 opacity-40" />
                  <p className="text-sm">No Corporation Tax periods.</p>
                </div>
              ) : (
                <PeriodTable data={ctPeriods} showSa={false} />
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="sa" className="mt-4">
          <Card className="workspace-panel overflow-hidden">
            <CardContent className="overflow-x-auto pt-4">
              {saPeriods.length === 0 ? (
                <div className="py-12 text-center text-muted-foreground">
                  <Calculator className="w-8 h-8 mx-auto mb-2 opacity-40" />
                  <p className="text-sm">No Self Assessment periods.</p>
                </div>
              ) : (
                <PeriodTable data={saPeriods} showCt={false} />
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>}

      {/* New period dialog */}
      <Dialog open={showNewPeriod} onOpenChange={setShowNewPeriod}>
        <DialogContent>
          <DialogHeader><DialogTitle>New Accounting Period</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Client</Label>
              <Select value={newClientId} onValueChange={setNewClientId}>
                <SelectTrigger><SelectValue placeholder="Select client" /></SelectTrigger>
                <SelectContent>
                  {clients.map((c: any) => (
                    <SelectItem key={c.id} value={c.id}>{c.legal_name}</SelectItem>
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
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Filing Deadline</Label>
                <Input type="date" value={newDeadline} onChange={(e) => setNewDeadline(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Period Type</Label>
                <Select value={newPeriodType} onValueChange={setNewPeriodType}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="annual">Annual</SelectItem>
                    <SelectItem value="transition">Transition</SelectItem>
                    <SelectItem value="short">Short Period</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label>Accounts Standard</Label>
              <Select value={newStandard} onValueChange={setNewStandard}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="FRS 102 Section 1A">FRS 102 Section 1A</SelectItem>
                  <SelectItem value="FRS 102">FRS 102 (Full)</SelectItem>
                  <SelectItem value="FRS 105">FRS 105 (Micro)</SelectItem>
                  <SelectItem value="Charity SORP">Charity SORP</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button className="w-full" onClick={() => createPeriod.mutate()} disabled={!mayPrepare || clientsError || createPeriod.isPending || !newClientId || !newPeriodStart || !newPeriodEnd}>
              Create Period
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
