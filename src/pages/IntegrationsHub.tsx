import { DishbeeStatementReview } from "@/components/DishbeeStatementReview";
import { FinancialEventPreflight } from "@/components/FinancialEventPreflight";
import { PortfolioConnectionReadiness } from "@/components/PortfolioConnectionReadiness";
import { FactoryConnectionPanel } from "@/components/intelligence/FactoryConnectionPanel";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useWorkspaceNavigation } from "@/hooks/useWorkspaceNavigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ArrowRight, RefreshCw, Receipt, Building2, CreditCard, Landmark } from "lucide-react";
import { Link } from "react-router-dom";

const integrations = [
  { key: "hmrc", label: "HMRC", description: "Tax and regulatory connection setup", icon: Receipt, route: "/practice/integrations/hmrc", action: "Open HMRC setup", readiness: "Setup workflow", limit: "Live filing acceptance and individual tax-service credentials must be verified separately." },
  { key: "companies_house", label: "Companies House", description: "Company records and secretarial workflows", icon: Building2, route: "/practice/integrations/companies-house", action: "Open Companies House setup", readiness: "Setup workflow", limit: "A recorded connection does not establish live filing acceptance." },
  { key: "stripe", label: "Stripe", description: "Invoice and payment workflows", icon: CreditCard, route: "/billing", action: "Open billing workspace", readiness: "Payment workflow", limit: "Verify payment processing, webhook delivery and reconciliation in the intended environment. This is not a configuration link." },
  { key: "gocardless", label: "GoCardless", description: "Direct Debit collections", icon: CreditCard, route: null, action: "", readiness: "Setup unavailable here", limit: "No verified configuration workflow is available from this screen. Confirm provider support with your practice administrator." },
  { key: "open_banking", label: "Open Banking", description: "Bank feeds and reconciliation", icon: Landmark, route: "/bank-feeds", action: "Open bank feeds", readiness: "Manual / sandbox only", limit: "TrueLayer mock-bank consent and manual CSV are available in code. Live bank connectivity is not enabled by this workflow." },
] as const;

export default function IntegrationsHub() {
  const nav = useWorkspaceNavigation();
  const allowed = nav.hasWorkspace("/practice/integrations");
  const query = useQuery({
    queryKey: ["integration-health", nav.tenantId, nav.user?.id, allowed],
    queryFn: async () => {
      const { data, error } = await supabase.from("integration_health")
        .select("provider,status,checked_at").eq("tenant_id", nav.tenantId!)
        .order("checked_at", { ascending: false });
      if (error) throw error;
      return data;
    },
    enabled: !!nav.tenantId && !!nav.user && allowed && !nav.loading,
  });
  if (nav.loading) return <p role="status">Checking integration access…</p>;
  if (!allowed) return <p role="alert">Integration workspace access required.</p>;
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Practice infrastructure</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Connections & readiness</h1><p className="mt-2 max-w-2xl text-sm text-muted-foreground">Manage authorised provider workflows and understand what has actually been verified.</p></div>
        <Button variant="outline" className="min-h-11" disabled={query.isFetching} onClick={()=>query.refetch()}><RefreshCw aria-hidden="true" className="mr-2 h-4 w-4"/>Refresh recorded checks</Button>
      </header>
      <section aria-label="Provider readiness" className="space-y-3">
        <p className="text-sm text-muted-foreground">Recorded health observations are not live connection tests, payment confirmation or regulatory approval.</p>
        {query.isError && <p role="alert" className="rounded-lg border border-destructive/30 p-3 text-sm text-destructive">Provider health could not be loaded. Connection status is unknown.</p>}
        <div className="grid gap-4 xl:grid-cols-2">
        {integrations.map(item=>{
          const Icon=item.icon;
          const st=query.isError?undefined:query.data?.find(h=>h.provider===item.key);
          const label=query.isError?"Unknown":query.isPending?"Loading…":st?.status==="connected"?"Recorded connected":st?.status==="error"?"Recorded error":st?.status?"Recorded "+st.status:"No recorded check";
          return <article key={item.key} className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 sm:p-5">
            <div className="flex flex-wrap items-start gap-3"><span className="rounded-lg bg-muted p-2"><Icon aria-hidden="true" className="h-5 w-5"/></span><div className="min-w-0 flex-1"><h2 className="font-semibold">{item.label}</h2><p className="mt-1 text-sm text-muted-foreground">{item.description}</p></div><Badge variant={st?.status==="error"?"destructive":"outline"} className="max-w-full whitespace-normal">{label}</Badge></div>
            <div className="space-y-1 border-t pt-3"><p className="text-sm font-medium">{item.readiness}</p><p className="text-sm text-muted-foreground">{item.limit}</p>{st?.checked_at&&<p className="text-xs text-muted-foreground">Recorded check: {new Date(st.checked_at).toLocaleString("en-GB")}</p>}</div>
            <div className="mt-auto">{item.route&&nav.hasWorkspace(item.route)?<Button asChild variant="outline" className="min-h-11"><Link to={item.route}>{item.action}<ArrowRight aria-hidden="true" className="ml-2 h-4 w-4"/></Link></Button>:item.route?<p className="text-xs text-muted-foreground">Workspace unavailable under your current role or subscription.</p>:null}</div>
          </article>;
        })}
        </div>
      </section>
      <FactoryConnectionPanel />
      <PortfolioConnectionReadiness />
      <FinancialEventPreflight key={String(nav.tenantId) + ":" + String(nav.user?.id)} />
      <DishbeeStatementReview key={"dishbee:" + String(nav.tenantId) + ":" + String(nav.user?.id)} />
    </div>
  );
}
