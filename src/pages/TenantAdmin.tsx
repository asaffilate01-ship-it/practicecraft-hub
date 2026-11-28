import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { usePermissions } from "@/hooks/usePermissions";
import { useAuth } from "@/contexts/AuthContext";
import { describeTenantUsage, isPracticeAdministrator } from "@/lib/tenantAdminSummary";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Users, CreditCard, Shield, Crown, CheckCircle2, RefreshCw } from "lucide-react";
import { KPICard } from "@/components/dashboard/KPICard";
import { WorkspacePageHeader } from "@/components/layout/WorkspacePageHeader";

const formatPrice = (pence: number) => Number.isSafeInteger(pence) && pence >= 0
  ? new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(pence / 100)
  : "—";
const limitLabel = (limit: number) => limit === -1 || limit >= 999999 ? "Unlimited" : String(limit);

export default function TenantAdmin() {
  const { tenantId, role, userKind, loading, can } = usePermissions();
  const { user } = useAuth();
  const allowed = isPracticeAdministrator({ userId: user?.id, tenantId, role, userKind, loading, canViewSettings: can("settings", "view") });

  const subscriptionQ = useQuery({
    queryKey: ["admin-subscription", tenantId, user?.id, allowed],
    enabled: allowed,
    queryFn: async () => {
      const { data, error } = await supabase.from("tenant_subscriptions")
        .select("id, status, billing_cycle, current_period_end, plan_id, subscription_plans(code, name, max_clients, max_users, allowed_modules)")
        .eq("tenant_id", tenantId!).in("status", ["active", "trial"]).maybeSingle();
      if (error) throw error;
      if (data && !data.subscription_plans) throw new Error("Subscription plan unavailable");
      return data;
    },
  });
  const usageQ = useQuery({
    queryKey: ["admin-active-client-count", tenantId, user?.id, allowed],
    enabled: allowed,
    queryFn: async () => {
      const { count, error } = await supabase.from("clients")
        .select("id", { count: "exact", head: true }).eq("tenant_id", tenantId!).eq("status", "active");
      if (error || count == null) throw error ?? new Error("Client usage unavailable");
      return count;
    },
  });
  const staffQ = useQuery({
    queryKey: ["admin-practice-profiles", tenantId, user?.id, allowed],
    enabled: allowed,
    queryFn: async () => {
      const { data, count, error } = await supabase.from("profiles")
        .select("id, full_name, email, created_at", { count: "exact" })
        .eq("tenant_id", tenantId!).order("created_at", { ascending: false }).limit(100);
      if (error || count == null) throw error ?? new Error("Profile count unavailable");
      const roles = data.length ? await supabase.from("user_roles").select("user_id, role")
        .eq("tenant_id", tenantId!).in("user_id", data.map(p => p.id)) : { data: [], error: null };
      if (roles.error) throw roles.error;
      return { count, profiles: data.map(p => ({
        ...p, roles: (roles.data ?? []).filter(r => r.user_id === p.id).map(r => r.role),
      })) };
    },
  });
  const plansQ = useQuery({
    queryKey: ["admin-plan-catalogue", tenantId, user?.id, allowed],
    enabled: allowed,
    queryFn: async () => {
      const { data, error } = await supabase.from("subscription_plans")
        .select("id, code, name, description, max_clients, max_users, allowed_modules, price_monthly_pence")
        .eq("is_active", true).order("sort_order");
      if (error) throw error;
      return data;
    },
  });
  const queries = [subscriptionQ, usageQ, staffQ, plansQ];
  const hasError = queries.some(q => q.isError);
  const sub = subscriptionQ.isSuccess && !subscriptionQ.isError ? subscriptionQ.data : undefined;
  const plan = sub?.subscription_plans;
  const clientUsage = describeTenantUsage(usageQ.isSuccess && !usageQ.isError ? usageQ.data : null, plan?.max_clients);
  const roster = staffQ.isSuccess && !staffQ.isError ? staffQ.data : undefined;
  const plans = plansQ.isSuccess && !plansQ.isError ? plansQ.data : [];
  const roleLabels: Record<string, string> = { firm_owner: "Firm Owner", super_admin: "Super Admin", manager: "Manager", staff: "Staff Accountant", payroll_officer: "Payroll Officer", client_user: "Client User", employee: "Employee" };

  if (!allowed) return <Card><CardContent className="p-6 text-sm" role="status">{loading ? "Checking administration permissions…" : "Practice owner administration access is required."}</CardContent></Card>;

  return (
    <div className="space-y-6">
      <WorkspacePageHeader eyebrow="Practice administration" title="Tenant Administration" description="Review subscription allowances, practice profiles and recorded role assignments."
        actions={<Button variant="outline" className="min-h-11 gap-2" onClick={() => queries.forEach(q => { void q.refetch(); })}><RefreshCw className="h-4 w-4" /> Refresh</Button>} />
      {hasError && <div role="alert" className="rounded-xl border border-destructive/40 p-4 text-sm">Some administration information could not be loaded. Missing figures are not zero. <Button variant="outline" onClick={() => queries.forEach(q => { if (q.isError) void q.refetch(); })}>Retry</Button></div>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KPICard title="Current plan" value={plan?.name ?? (sub === null ? "No active plan visible" : "—")} change={sub?.status ?? "Active/trial subscriptions only"} icon={Crown} />
        <KPICard title="Visible active clients" value={clientUsage.label} change={clientUsage.detail} changeType={clientUsage.nearLimit ? "negative" : "neutral"} icon={Users} />
        <KPICard title="Visible practice profiles" value={roster?.count ?? "—"} change="Not a verified billable seat count" icon={Shield} />
        <KPICard title="Billing cycle" value={sub?.billing_cycle === "annual" ? "Annual" : sub?.billing_cycle === "monthly" ? "Monthly" : "—"} change={sub?.current_period_end ? `Recorded period end: ${sub.current_period_end.slice(0, 10)}` : "Billing period unavailable"} icon={CreditCard} />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="workspace-panel">
          <CardHeader><CardTitle className="text-base">Client allowance</CardTitle><CardDescription>Recorded plan allowance and accessible active client records.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            {clientUsage.percent !== null && <Progress aria-label="Visible client usage" value={clientUsage.percent} />}
            <p className="text-sm font-medium">{clientUsage.label}</p>
            <p className="text-sm text-muted-foreground">{clientUsage.detail}. Access policies may limit the count.</p>
          </CardContent>
        </Card>
        <Card className="workspace-panel">
          <CardHeader><CardTitle className="text-base">Staff allowance</CardTitle><CardDescription>Plan limit, not a count of assigned seats.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xl font-semibold">{plan ? limitLabel(plan.max_users) : "—"}</p>
            <p className="text-sm text-muted-foreground">A complete authorised membership roster is required before calculating occupied seats.</p>
          </CardContent>
        </Card>
      </div>
      <Card className="workspace-panel">
        <CardHeader><CardTitle className="text-base">Subscription plans</CardTitle><CardDescription>Recorded catalogue prices and allowances. Changes require a verified billing workflow; no change is made here.</CardDescription></CardHeader>
        <CardContent>
          {plansQ.isPending ? <p role="status">Loading plans…</p> : plansQ.isError ? <p role="status">Catalogue unavailable.</p> : plans.length === 0 ? <p className="text-sm text-muted-foreground">No active plans visible.</p> :
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{plans.map(p => <Card key={p.id} className={sub?.plan_id === p.id ? "border-primary" : ""}>
              <CardHeader><div className="flex flex-wrap items-center justify-between gap-2"><CardTitle className="text-lg">{p.name}</CardTitle>{sub?.plan_id === p.id && <Badge>Current</Badge>}</div><CardDescription>{p.description}</CardDescription></CardHeader>
              <CardContent className="space-y-3"><p className="font-serif text-2xl font-semibold">{formatPrice(p.price_monthly_pence)} <span className="text-sm font-normal text-muted-foreground">/ month</span></p>
                <p className="flex items-center gap-2 text-sm"><CheckCircle2 className="h-4 w-4 text-primary" />{limitLabel(p.max_clients)} clients</p>
                <p className="flex items-center gap-2 text-sm"><CheckCircle2 className="h-4 w-4 text-primary" />{limitLabel(p.max_users)} users</p>
                <p className="text-sm text-muted-foreground">{Array.isArray(p.allowed_modules) ? p.allowed_modules.length + " recorded modules" : "Module details unavailable"}</p>
              </CardContent>
            </Card>)}</div>}
        </CardContent>
      </Card>
      <Card className="workspace-panel">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div><CardTitle className="text-base">Practice profiles and access</CardTitle><CardDescription>Up to 100 visible profiles. Roles are displayed only where the database authorises the read.</CardDescription></div>
          <Button asChild variant="outline" className="min-h-11"><Link to="/practice/roles">Role definitions</Link></Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">Invitations, role assignment and membership removal require a controlled server-side workflow. They are not performed from this dashboard.</p>
          {staffQ.isPending ? <p role="status">Loading practice profiles…</p> : !roster ? <p role="status">Profile information unavailable.</p> : !roster.profiles.length ? <p className="text-sm text-muted-foreground">No profiles visible.</p> :
            <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Visible role assignments</TableHead><TableHead>Profile created</TableHead></TableRow></TableHeader>
              <TableBody>{roster.profiles.map(p => <TableRow key={p.id}><TableCell className="font-medium">{p.full_name || "—"}</TableCell><TableCell className="break-all">{p.email || "—"}</TableCell>
                <TableCell><div className="flex flex-wrap gap-1">{p.roles.length ? p.roles.map(r => <Badge key={r} variant="secondary">{roleLabels[r] ?? r}</Badge>) : <span className="text-sm text-muted-foreground">Not verified</span>}</div></TableCell>
                <TableCell className="whitespace-nowrap text-muted-foreground">{p.created_at.slice(0, 10)}</TableCell></TableRow>)}</TableBody></Table></div>}
          {roster && roster.count > roster.profiles.length && <p className="text-xs text-muted-foreground">Showing {roster.profiles.length} of {roster.count} accessible profiles.</p>}
        </CardContent>
      </Card>
      {plan && Array.isArray(plan.allowed_modules) && <Card className="workspace-panel"><CardHeader><CardTitle className="text-base">Recorded plan modules</CardTitle><CardDescription>Subscription entitlements do not override database permissions.</CardDescription></CardHeader><CardContent className="flex flex-wrap gap-2">{plan.allowed_modules.map(mod => <Badge key={mod} variant="secondary">{mod.replace(/_/g, " ")}</Badge>)}</CardContent></Card>}
    </div>
  );
}
