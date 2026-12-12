import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { PORTAL_INVOICE_STATUSES } from "@/lib/portalInvoice";
import { useFeatures } from "@/portal/features/FeaturesProvider";
import { OPEN_REQUEST_STATUSES } from "@/lib/documentRequestFlow";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DueDatePill } from "@/components/ui/due-date-pill";
import { useBranding } from "@/portal/branding/BrandingProvider";
import {
  CalendarClock, FileText, MessageSquare, Upload,
  AlertTriangle, CheckCircle2, Clock,
} from "lucide-react";

export default function PortalHomePage() {
  const branding = useBranding();
  const features=useFeatures();
  const { user } = useAuth();

  // Get portal user's client + tenant
  const membership = useQuery({
    queryKey: ["portal-user", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("portal_users")
        .select("client_id, tenant_id, portal_role, clients(legal_name)")
        .eq("user_id", user!.id)
        .eq("status", "active")
        .single();
      if (error) throw error;
      return data;
    },
    enabled: !!user,
    staleTime: 5 * 60_000,
  });

  const portalUser = membership.isSuccess && !membership.isError ? membership.data : undefined;
  const clientId = portalUser?.client_id;
  const tenantId = portalUser?.tenant_id;
  const allowed = !!user && !!clientId && !!tenantId && ["client_admin","client_user"].includes(portalUser?.portal_role??"");

  // Upcoming deadlines from accounts_periods + tasks
  const deadlinesQuery = useQuery({
    queryKey: ["home-portal-deadlines", tenantId, clientId, user?.id, allowed],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tasks")
        .select("id, title, due_date, status, priority")
        .eq("tenant_id", tenantId!)
        .eq("client_id", clientId!)
        .in("status", ["todo", "in_progress", "awaiting_client"])
        .not("due_date", "is", null)
        .order("due_date", { ascending: true })
        .limit(8);
      if (error) throw error;
      return data;
    },
    enabled: allowed,
  });

  // Recent invoices
  const invoicesQuery = useQuery({
    queryKey: ["home-portal-invoices-summary", tenantId, clientId, user?.id, allowed,features.invoices],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("invoices")
        .select("id, invoice_number, total, status, due_date, issue_date")
        .eq("tenant_id", tenantId!)
        .eq("client_id", clientId!)
        .in("status",PORTAL_INVOICE_STATUSES)
        .order("issue_date", { ascending: false })
        .limit(5);
      if (error) throw error;
      return data;
    },
    enabled: allowed&&features.invoices===true,
  });

  // Document requests awaiting client
  const docRequestsQuery = useQuery({
    queryKey: ["home-portal-doc-requests", tenantId, clientId, user?.id, allowed],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("document_requests")
        .select("id, title, due_date, status")
        .eq("tenant_id", tenantId!)
        .eq("client_id", clientId!)
        .in("status", OPEN_REQUEST_STATUSES)
        .order("due_date", { ascending: true })
        .limit(5);
      if (error) throw error;
      return data;
    },
    enabled: allowed,
  });

  // Unread message threads
  const threadsQuery = useQuery({
    queryKey: ["home-portal-threads-summary", tenantId, clientId, user?.id, allowed],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("message_threads")
        .select("id, subject, last_message_at")
        .eq("tenant_id", tenantId!)
        .eq("client_id", clientId!)
        .order("last_message_at", { ascending: false })
        .limit(3);
      if (error) throw error;
      return data;
    },
    enabled: allowed,
  });

  const totals = useQuery({
    queryKey: ["portal-home-totals", tenantId, clientId, user?.id, allowed,features.invoices],
    enabled: allowed,
    queryFn: async () => {
      const [tasks, docs, bills] = await Promise.all([
        supabase.from("tasks").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId!).eq("client_id", clientId!).in("status", ["todo", "in_progress", "awaiting_client"]).not("due_date", "is", null),
        supabase.from("document_requests").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId!).eq("client_id", clientId!).in("status", OPEN_REQUEST_STATUSES),
        features.invoices===true?supabase.from("invoices").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId!).eq("client_id", clientId!).in("status", ["sent", "overdue","partially_paid"]):Promise.resolve({count:0,error:null}),
      ]);
      for (const result of [tasks, docs, bills]) if (result.error || result.count == null) throw new Error("Dashboard counts unavailable");
      return { deadlines: tasks.count, documents: docs.count, invoices: bills.count };
    },
  });
  const deadlines = deadlinesQuery.isError ? [] : deadlinesQuery.data ?? [];
  const invoices = features.invoices!==true||invoicesQuery.isError ? [] : invoicesQuery.data ?? [];
  const docRequests = docRequestsQuery.isError ? [] : docRequestsQuery.data ?? [];
  const threads = threadsQuery.isError ? [] : threadsQuery.data ?? [];
  const queries = [deadlinesQuery, invoicesQuery, docRequestsQuery, threadsQuery, totals];
  const hasError = queries.some(q => q.isError);
  const clientName = (portalUser?.clients as any)?.legal_name ?? "Your Company";
  const practiceName = branding?.practiceName ?? "Your Practice";
  const openDeadlines = totals.isSuccess && !totals.isError ? totals.data.deadlines : "—";
  const pendingDocs = totals.isSuccess && !totals.isError ? totals.data.documents : "—";
  const unpaidInvoices = totals.isSuccess && !totals.isError ? totals.data.invoices : "—";
  if (!allowed) return <div className="p-4" role="status">{membership.isLoading ? "Loading authorised client workspace…" : "Client workspace unavailable."} {membership.isError && <Button variant="outline" onClick={() => void membership.refetch()}>Retry</Button>}</div>;

  return (
    <div className="p-3 sm:p-6 space-y-6">
      {hasError && <div role="alert" className="rounded-xl border border-destructive/40 p-4 text-sm">Some dashboard information is unavailable. <Button variant="outline" onClick={() => queries.forEach(q => { if (q.isError) void q.refetch(); })}>Retry</Button></div>}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Home</h1>
          <p className="text-sm text-muted-foreground">Overview of deadlines, messages, and payments.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link to="/portal/documents"><Upload className="w-3.5 h-3.5 mr-1.5" /> Upload documents</Link>
          </Button>
          <Button size="sm" asChild>
            <Link to="/portal/messages"><MessageSquare className="w-3.5 h-3.5 mr-1.5" /> Message practice</Link>
          </Button>
        </div>
      </div>

      {/* KPI row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Client</div>
            <div className="text-sm font-semibold">{clientName}</div>
            <div className="text-xs text-muted-foreground">Practice: {practiceName}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-start gap-3">
            <div className="w-8 h-8 rounded-lg bg-warning/10 flex items-center justify-center shrink-0">
              <CalendarClock className="w-4 h-4 text-warning" />
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Open dated tasks</div>
              <div className="text-2xl font-semibold">{openDeadlines}</div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-start gap-3">
            <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4 text-primary" />
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Documents needed</div>
              <div className="text-2xl font-semibold">{pendingDocs}</div>
            </div>
          </CardContent>
        </Card>
        {features.invoices===true&&<Card>
          <CardContent className="p-4 flex items-start gap-3">
            <div className="w-8 h-8 rounded-lg bg-destructive/10 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4 text-destructive" />
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Open-status invoices</div>
              <div className="text-2xl font-semibold">{unpaidInvoices}</div>
            </div>
          </CardContent>
        </Card>}
      </div>

      <Card className="workspace-panel">
        <CardContent className="p-4 sm:p-5 space-y-4">
          <div><h2 className="font-semibold">Send your accounting records</h2><p className="text-sm text-muted-foreground">Choose what you want to send to the accounting team. Each upload is received for review, not automatically posted.</p></div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {[
              ["receipt", "Receipts & expenses", "Take a receipt photo or upload files"],
              ["invoice", "Sales & supplier invoices", "Invoices and credit notes"],
              ["bank_statement", "Bank & card statements", "PDF, CSV or spreadsheet exports"],
              ["prior_accounts", "Previous accounts", "Signed statements and comparatives"],
              ["trial_balance", "Trial balances", "Ledger exports and opening balances"],
              ["working_papers", "Year-end evidence", "Assets, loans, stock and adjustments"],
            ].map(([id, label, description]) => <Link key={id} to={`/portal/documents?category=${id}`} className="flex min-h-16 items-center gap-3 rounded-xl border p-3 hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring"><Upload className="h-4 w-4 shrink-0 text-primary" /><div className="min-w-0"><span className="block text-sm font-semibold">{label}</span><span className="block text-xs text-muted-foreground">{description}</span></div></Link>)}
          </div>
          <Link to="/portal/documents" className="text-sm font-medium text-primary underline-offset-4 hover:underline">View all evidence categories and received documents</Link>
        </CardContent>
      </Card>

      {/* Document requests (alerts) */}
      {docRequests.length > 0 && (
        <Card>
          <CardContent className="p-4">
            <div className="text-sm font-semibold mb-3">Recent document requests</div>
            <div className="space-y-2">
              {docRequests.map((r: any) => (
                <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 border rounded-lg p-3">
                  <span className="text-sm">{r.title}</span>
                  <div className="flex items-center gap-2">
                    {r.due_date && <DueDatePill dueDate={r.due_date} />}
                    <Button variant="outline" size="sm" asChild>
                      <Link to={`/portal/documents?request=${r.id}`}>Attach evidence</Link>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Deadlines table */}
        <Card>
          <CardContent className="p-0">
            <div className="px-4 py-3 border-b flex items-center justify-between">
              <span className="text-sm font-semibold">Upcoming deadlines</span>
              <Link to="/portal/deadlines" className="text-sm text-primary hover:underline">View all</Link>
            </div>
            {deadlinesQuery.isError || deadlinesQuery.isPending ? <p className="p-4 text-sm" role="status">{deadlinesQuery.isError ? "Deadlines unavailable." : "Loading deadlines…"}</p> : deadlines.length === 0 ? (
              <div className="py-10 text-center text-muted-foreground">
                <CheckCircle2 className="w-6 h-6 mx-auto mb-2 opacity-40" />
                <p className="text-sm">No open dated tasks recorded.</p>
              </div>
            ) : (
              <>
                {deadlines.map((d: any) => (
                  <div key={d.id} className="flex items-center justify-between px-4 py-3 border-t text-sm">
                    <div>
                      <div className="font-medium">{d.title}</div>
                      <div className="text-xs text-muted-foreground capitalize">{d.priority || "normal"} priority</div>
                    </div>
                    {d.due_date && <DueDatePill dueDate={d.due_date} />}
                  </div>
                ))}
              </>
            )}
          </CardContent>
        </Card>

        {/* Recent invoices */}
        {features.invoices===true&&<Card>
          <CardContent className="p-0">
            <div className="px-4 py-3 border-b flex items-center justify-between">
              <span className="text-sm font-semibold">Recent invoices</span>
              <Link to="/portal/invoices" className="text-sm text-primary hover:underline">View all</Link>
            </div>
            {invoicesQuery.isError || invoicesQuery.isPending ? <p className="p-4 text-sm" role="status">{invoicesQuery.isError ? "Invoices unavailable." : "Loading invoices…"}</p> : invoices.length === 0 ? (
              <div className="py-10 text-center text-muted-foreground">
                <FileText className="w-6 h-6 mx-auto mb-2 opacity-40" />
                <p className="text-sm">No invoices yet.</p>
              </div>
            ) : (
              <>
                {invoices.map((inv: any) => (
                  <Link key={inv.id} to={`/portal/invoices/${inv.id}`} className="flex items-center justify-between px-4 py-3 border-t text-sm hover:bg-muted/50 transition-colors">
                    <div>
                      <div className="font-medium">{inv.invoice_number}</div>
                      <div className="text-xs text-muted-foreground">
                        {inv.issue_date ? new Date(inv.issue_date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—"}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-sm">£{Number(inv.total || 0).toFixed(2)}</span>
                      <Badge variant={inv.status === "paid" ? "default" : inv.status === "overdue" ? "destructive" : "secondary"} className="text-xs capitalize">
                        {inv.status}
                      </Badge>
                    </div>
                  </Link>
                ))}
              </>
            )}
          </CardContent>
        </Card>}
      </div>

      {/* Recent messages */}
      {threads.length > 0 && (
        <Card>
          <CardContent className="p-0">
            <div className="px-4 py-3 border-b flex items-center justify-between">
              <span className="text-sm font-semibold">Recent messages</span>
              <Link to="/portal/messages" className="text-sm text-primary hover:underline">View all</Link>
            </div>
            {threads.map((t: any) => (
              <Link key={t.id} to={`/portal/messages/${t.id}`} className="flex items-center justify-between px-4 py-3 border-t text-sm hover:bg-muted/50 transition-colors">
                <div className="font-medium">{t.subject}</div>
                <div className="text-xs text-muted-foreground">
                  {t.last_message_at ? new Date(t.last_message_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : ""}
                </div>
              </Link>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
