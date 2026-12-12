import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { usePortalClientRecordScope } from "@/hooks/usePortalClientRecordScope";
import { portalDateLabel, portalTimestampLabel, recordedVatAmount } from "@/lib/portalRecordScope";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RefreshCw } from "lucide-react";

export default function PortalVatPage() {
  const scope = usePortalClientRecordScope("vat");
  const query = useQuery({
    queryKey: ["scoped-portal-vat", ...scope.key],
    enabled: scope.allowed,
    queryFn: async () => {
      const [client, returns] = await Promise.all([
        supabase.from("clients").select("vat_number").eq("tenant_id", scope.tenantId!).eq("id", scope.clientId!).single(),
        supabase.from("vat_returns").select("id,period_start,period_end,box1,box5,status,submitted_at")
          .eq("tenant_id", scope.tenantId!).eq("client_id", scope.clientId!).order("period_end", { ascending: false }).limit(20),
      ]);
      if (client.error || !client.data || returns.error) throw new Error("VAT records unavailable");
      return { vatNumber: client.data.vat_number, returns: returns.data };
    },
  });
  const data = scope.allowed && query.isSuccess && !query.isError ? query.data : null;
  return <div className="space-y-4 p-3 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-xl font-semibold">VAT records</h1><p className="text-sm text-muted-foreground">Latest 20 recorded VAT returns, including preparation records. A recorded submission status does not confirm HMRC acceptance.</p></div>
      {scope.allowed && <Button variant="outline" className="min-h-11" disabled={query.isFetching} onClick={() => void query.refetch()}><RefreshCw className="mr-2 h-4 w-4"/>Refresh</Button>}
    </div>
    {!scope.allowed ? <p role="status">{scope.loading ? "Checking client access…" : "VAT records are unavailable. Contact your practice if you expect access."}</p>
      : query.isError ? <p role="alert">VAT records could not be loaded. Refresh to retry.</p>
      : query.isPending ? <p role="status">Loading VAT records…</p>
      : data && <>
        <p className="text-sm text-muted-foreground">VAT registration number: {data.vatNumber || "Not recorded"}</p>
        {!data.returns.length ? <p className="rounded-xl border p-6 text-sm">No VAT returns returned for this client.</p>
          : <div className="space-y-2">{data.returns.map(row => <Card key={row.id}><CardContent className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-medium">{portalDateLabel(row.period_start)} – {portalDateLabel(row.period_end)}</h2><Badge variant="outline">Recorded: {row.status.replace(/_/g, " ")}</Badge></div>
            <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3"><div><dt className="text-muted-foreground">Box 1 · Output VAT</dt><dd className="font-medium tabular-nums">{recordedVatAmount(row.box1)}</dd></div><div><dt className="text-muted-foreground">Box 5 · Net VAT</dt><dd className="font-medium tabular-nums">{recordedVatAmount(row.box5)}</dd></div><div><dt className="text-muted-foreground">Recorded submission time</dt><dd>{portalTimestampLabel(row.submitted_at)}</dd></div></dl>
          </CardContent></Card>)}</div>}
      </>}
  </div>;
}
