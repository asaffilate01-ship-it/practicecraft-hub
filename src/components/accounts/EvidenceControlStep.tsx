import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { usePermissions } from "@/hooks/usePermissions";
import { useAuth } from "@/contexts/AuthContext";
import { isDocumentedConfirmation } from "@/lib/accountsConfirmations";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { AlertTriangle, ArrowRight, Banknote, CheckCircle2, FileSearch, Files, ListChecks } from "lucide-react";

type Props = {
  clientId: string;
  periodId: string;
  periodStart: string;
  periodEnd: string;
};

const countQuery = async (
  table: "documents" | "bank_transactions" | "evidence_matches" | "duplicate_candidates" | "year_end_checks",
  filters: Array<[string, string]>,
) => {
  let query = (supabase.from(table) as any).select("id", { count: "exact", head: true });
  for (const [column, value] of filters) query = query.eq(column, value);
  const { count, error } = await query;
  if (error) throw error;
  if (count == null) throw new Error("Evidence count unavailable");
  return count;
};

export function EvidenceControlStep({ clientId, periodId, periodStart, periodEnd }: Props) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { tenantId, can, userKind, loading } = usePermissions();
  const allowed = !!user && !!tenantId && !!clientId && !!periodId && !loading && userKind === "staff" && can("accounts", "view");

  const { data, isError, isLoading, refetch } = useQuery({
    queryKey: ["accounts-wizard-evidence", clientId, periodId, tenantId, user?.id, allowed],
    enabled: allowed,
    queryFn: async () => {
      const period = await supabase.from("accounts_periods").select("id").eq("tenant_id", tenantId!).eq("client_id", clientId).eq("id", periodId).single();
      if (period.error || !period.data) throw new Error("Accounting period unavailable");
      const clientFilters: Array<[string, string]> = [["tenant_id", tenantId!], ["client_id", clientId]];
      const periodFilters: Array<[string, string]> = [...clientFilters, ["period_id", periodId]];
      const [documents, priorAccounts, trialBalances, transactions, confirmedMatches, suggestedMatches, duplicates, controls] = await Promise.all([
        countQuery("documents", clientFilters),
        Promise.all(["/portal/prior_accounts","/staff/prior_accounts"].map(folder=>countQuery("documents",[...clientFilters,["folder_path",folder]]))).then(counts=>counts.reduce((n,c)=>n+c,0)),
        Promise.all(["/portal/trial_balance","/staff/trial_balance"].map(folder=>countQuery("documents",[...clientFilters,["folder_path",folder]]))).then(counts=>counts.reduce((n,c)=>n+c,0)),
        (async () => {
          const { count, error } = await supabase
            .from("bank_transactions")
            .select("id", { count: "exact", head: true })
            .eq("tenant_id", tenantId!)
            .eq("client_id", clientId)
            .gte("transaction_date", periodStart)
            .lte("transaction_date", periodEnd);
          if (error) throw error;
          if (count == null) throw new Error("Bank count unavailable");
          return count;
        })(),
        countQuery("evidence_matches", [...periodFilters, ["status", "confirmed"]]),
        countQuery("evidence_matches", [...periodFilters, ["status", "suggested"]]),
        countQuery("duplicate_candidates", [...periodFilters, ["status", "open"]]),
        supabase.from("year_end_checks").select("status, notes", { count: "exact" }).eq("tenant_id", tenantId!).eq("client_id", clientId).eq("period_id", periodId).limit(200),
      ]);
      if (controls.error || controls.count == null || controls.data.length !== controls.count) throw new Error("Full year-end checklist unavailable");
      return { documents, priorAccounts, trialBalances, transactions, confirmedMatches, suggestedMatches, duplicates, checks: controls.count, completedChecks: controls.data.filter(isDocumentedConfirmation).length };
    },
  });

  if (!allowed) return <p role="status">Evidence access not confirmed.</p>;
  if (isError) return <Card><CardContent className="p-4" role="alert">Evidence information unavailable. <Button variant="outline" onClick={() => void refetch()}>Retry</Button></CardContent></Card>;
  if (isLoading || !data) return <p role="status">Loading evidence and accountant confirmations…</p>;
  const checklistProgress = data?.checks ? Math.round((data.completedChecks / data.checks) * 100) : 0;
  const isReady = !!data && data.suggestedMatches === 0 && data.duplicates === 0 && data.checks > 0 && checklistProgress === 100;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2">
              <CardTitle>Evidence and close controls</CardTitle>
              <Badge variant={isReady ? "default" : "secondary"}>{isReady ? "Recorded decisions" : "Review required"}</Badge>
            </div>
            <CardDescription>Complete the bank-document review and year-end controls before relying on the trial balance and generated statements.</CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            {can("documents","view") && <Button variant="outline" onClick={() => navigate("/documents/requests?client="+encodeURIComponent(clientId))}>Request / review evidence</Button>}
            <Button onClick={() => navigate(`/review-centre?client=${clientId}&period=${periodId}`)}>Open AI Review Centre <ArrowRight className="ml-2 h-4 w-4" /></Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: "Client documents", value: data.documents, icon: Files },
              { label: "Previous accounts uploads", value: data.priorAccounts, icon: Files },
              { label: "Trial balance uploads", value: data.trialBalances, icon: Files },
              { label: "Bank items", value: data?.transactions ?? 0, icon: Banknote },
              { label: "Confirmed matches", value: data?.confirmedMatches ?? 0, icon: FileSearch },
              { label: "Matches to review", value: data?.suggestedMatches ?? 0, icon: AlertTriangle },
              { label: "Possible duplicates", value: data?.duplicates ?? 0, icon: AlertTriangle },
            ].map((item) => (
              <div key={item.label} className="rounded-lg border p-4">
                <item.icon className="mb-3 h-4 w-4 text-primary" />
                <div className="text-2xl font-bold">{item.value}</div>
                <div className="text-xs text-muted-foreground">{item.label}</div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Document counts cover the client’s records, not verified coverage of this period. Uploaded prior accounts and trial balances still require mapping and reconciliation.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><ListChecks className="h-4 w-4" /> Year-end readiness</CardTitle>
          <CardDescription>The checklist covers evidence, balances, fixed assets, depreciation, accruals, prepayments, tax and disclosures.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="mb-2 flex justify-between text-sm"><span>{data?.completedChecks ?? 0} of {data?.checks ?? 0} decisions documented</span><span className="font-semibold">{checklistProgress}%</span></div>
          <Progress value={checklistProgress} />
          {isReady && <div className="mt-4 flex items-center gap-2 text-sm text-primary"><CheckCircle2 className="h-4 w-4" /> All visible checklist decisions are documented and the visible duplicate/match queues are clear. Independent review and filing validation remain separate.</div>}
        </CardContent>
      </Card>
    </div>
  );
}
