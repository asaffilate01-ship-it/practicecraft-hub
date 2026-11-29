import { useEffect, useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Check, Crown, CreditCard } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { usePermissions } from "@/hooks/usePermissions";
import { useAuth } from "@/contexts/AuthContext";
import { trustedBillingPortalUrl } from "@/lib/subscriptionEntitlements";
import { WorkspacePageHeader } from "@/components/layout/WorkspacePageHeader";
import { toast } from "sonner";

const money = (pence: number) => Number.isSafeInteger(pence) && pence >= 0
  ? new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(pence / 100)
  : "—";
const allowance = (value: number) => value === -1 || value >= 999999 ? "Unlimited" : Number.isSafeInteger(value) && value >= 0 ? String(value) : "Unavailable";

export default function BillingPlans() {
  const { tenantId, userKind, role, can, loading } = usePermissions();
  const { user } = useAuth();
  const allowed = !!user && !!tenantId && !!role && userKind === "staff" && !loading && can("billing", "view");
  const canManage = allowed && (role === "firm_owner" || role === "super_admin");
  const scope = canManage ? `${tenantId}:${user?.id}` : "";
  const scopeRef = useRef(scope);
  const busy = useRef(false);
  const [opening, setOpening] = useState(false);
  useEffect(() => {
    scopeRef.current = scope;
    return () => { scopeRef.current = ""; };
  }, [scope]);

  const catalogue = useQuery({
    queryKey: ["billing-plan-catalogue", tenantId, user?.id, allowed],
    enabled: allowed,
    queryFn: async () => {
      const { data, error } = await supabase.from("subscription_plans")
        .select("id, code, name, description, price_monthly_pence, max_clients, max_users, allowed_modules")
        .eq("is_active", true).order("price_monthly_pence");
      if (error) throw error;
      return data;
    },
  });

  const current = useQuery({
    queryKey: ["current-subscription", tenantId, user?.id, allowed],
    enabled: allowed,
    queryFn: async () => {
      const { data, error } = await supabase.from("tenant_subscriptions")
        .select("id, plan_id, status, billing_cycle, current_period_end, subscription_plans(name)")
        .eq("tenant_id", tenantId!).in("status", ["active", "trial"]).maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const manage = async () => {
    if (!canManage || !scope || scopeRef.current !== scope || busy.current) return;
    busy.current = true;
    setOpening(true);
    try {
      const { data, error } = await supabase.functions.invoke("stripe", {
        body: { action: "billing-portal", returnUrl: `${window.location.origin}/billing/plans` },
      });
      if (error) throw error;
      const url = trustedBillingPortalUrl(data?.url);
      if (!url) throw new Error("Billing portal did not return a trusted link");
      if (scopeRef.current === scope) window.location.assign(url);
    } catch {
      if (scopeRef.current === scope) toast.error("Billing portal unavailable. Confirm the linked Stripe customer and billing configuration with your practice administrator.");
    } finally {
      busy.current = false;
      setOpening(false);
    }
  };

  if (!allowed) return <Card><CardContent className="p-6" role="status">{loading ? "Checking billing permissions…" : "Billing access is unavailable."}</CardContent></Card>;
  const plans = catalogue.isSuccess && !catalogue.isError ? catalogue.data : [];
  const sub = current.isSuccess && !current.isError ? current.data : undefined;
  return <div className="space-y-6">
    <WorkspacePageHeader eyebrow="Practice billing" title="Billing plans" description="Review recorded plan allowances and manage your existing subscription through Stripe."
      actions={canManage && <Button className="min-h-11 gap-2" disabled={opening} onClick={() => void manage()}><CreditCard className="h-4 w-4" />{opening ? "Opening billing portal…" : "Manage billing in Stripe"}</Button>} />
    <Card><CardHeader><CardTitle className="text-base">Recorded subscription</CardTitle></CardHeader><CardContent className="space-y-2">
      {current.isError ? <div role="alert">Subscription unavailable. <Button variant="outline" onClick={() => void current.refetch()}>Retry</Button></div> : current.isPending ? <p role="status">Loading subscription…</p> : sub ? <>
        <p className="text-lg font-semibold">{sub.subscription_plans?.name ?? "Plan details unavailable"}</p>
        <p className="text-sm text-muted-foreground">Recorded status: {sub.status} · {sub.billing_cycle} · Period end: {sub.current_period_end.slice(0, 10)}</p>
      </> : <p>No active or trial subscription visible.</p>}
      <p className="text-sm text-muted-foreground">Plan changes, payment methods and invoices depend on the configured Stripe portal. This page does not create a new subscription or confirm a payment.</p>
    </CardContent></Card>
    {catalogue.isError ? <div role="alert">Plan catalogue unavailable. <Button variant="outline" onClick={() => void catalogue.refetch()}>Retry</Button></div> : catalogue.isPending ? <p role="status">Loading plan catalogue…</p> : plans.length === 0 ? <p className="text-muted-foreground">No active plans visible.</p> :
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{plans.map(plan => <Card key={plan.id} className={sub?.plan_id === plan.id ? "border-primary" : ""}>
        <CardHeader><div className="flex flex-wrap justify-between gap-2"><CardTitle className="text-lg">{plan.name}</CardTitle>{sub?.plan_id === plan.id && <Badge><Crown className="mr-1 h-3 w-3" />Current</Badge>}</div><CardDescription>{plan.description}</CardDescription>
          <p className="font-serif text-3xl font-semibold">{money(plan.price_monthly_pence)} <span className="text-sm font-normal text-muted-foreground">/ month</span></p>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p className="flex items-center gap-2"><Check className="h-4 w-4 text-primary" />{allowance(plan.max_clients)} clients</p>
          <p className="flex items-center gap-2"><Check className="h-4 w-4 text-primary" />{allowance(plan.max_users)} users</p>
          {plan.allowed_modules.map(module => <p key={module} className="flex items-center gap-2 capitalize"><Check className="h-4 w-4 text-primary" />{module.replace(/_/g, " ")}</p>)}
          <p className="pt-2 text-xs text-muted-foreground">Catalogue price; verify the actual amount and available changes in Stripe.</p>
        </CardContent>
      </Card>)}</div>}
  </div>;
}
