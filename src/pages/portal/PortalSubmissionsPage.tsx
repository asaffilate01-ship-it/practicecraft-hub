import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { usePortalClientRecordScope } from "@/hooks/usePortalClientRecordScope";
import { portalTimestampLabel } from "@/lib/portalRecordScope";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RefreshCw } from "lucide-react";

export default function PortalSubmissionsPage() {
  const scope = usePortalClientRecordScope("submissions");
  const query = useQuery({
    queryKey: ["scoped-portal-submissions", ...scope.key],
    enabled: scope.allowed,
    queryFn: async () => {
      const { data, error } = await supabase.from("submission_jobs")
        .select("id,provider,submission_type,status,created_at,updated_at")
        .eq("tenant_id", scope.tenantId!).eq("client_id", scope.clientId!)
        .order("created_at", { ascending: false }).limit(50);
      if (error) throw error;
      return data;
    },
  });
  const rows = scope.allowed && query.isSuccess && !query.isError ? query.data : [];
  return <div className="space-y-4 p-3 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-xl font-semibold">Filing records</h1><p className="text-sm text-muted-foreground">Latest 50 recorded submission jobs. A recorded status is not independent evidence of provider acceptance; request the filing receipt from your practice.</p></div>
      {scope.allowed && <Button variant="outline" className="min-h-11" disabled={query.isFetching} onClick={() => void query.refetch()}><RefreshCw className="mr-2 h-4 w-4"/>Refresh</Button>}
    </div>
    {!scope.allowed ? <p role="status">{scope.loading ? "Checking client access…" : "Filing records are unavailable. Contact your practice if you expect access."}</p>
      : query.isError ? <p role="alert">Filing records could not be loaded. Refresh to retry.</p>
      : query.isPending ? <p role="status">Loading filing records…</p>
      : !rows.length ? <p className="rounded-xl border p-6 text-sm">No submission jobs returned for this client.</p>
      : <div className="space-y-2">{rows.map(row => <Card key={row.id}><CardContent className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center">
        <div className="min-w-0"><p className="break-words font-medium">{row.submission_type.replace(/_/g, " ")}</p><p className="break-words text-xs uppercase text-muted-foreground">{row.provider}</p></div>
        <div className="text-sm"><p className="text-xs text-muted-foreground">Record last updated</p><p>{portalTimestampLabel(row.updated_at)}</p></div>
        <div><Badge variant="outline" className="whitespace-normal">Recorded: {row.status.replace(/_/g, " ")}</Badge></div>
      </CardContent></Card>)}</div>}
  </div>;
}
