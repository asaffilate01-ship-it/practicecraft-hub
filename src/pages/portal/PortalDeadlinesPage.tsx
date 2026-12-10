import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { usePortalClientRecordScope } from "@/hooks/usePortalClientRecordScope";
import { portalDateLabel, portalDeadlineCountdown } from "@/lib/portalRecordScope";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RefreshCw } from "lucide-react";

export default function PortalDeadlinesPage() {
  const scope = usePortalClientRecordScope("deadlines");
  const query = useQuery({
    queryKey: ["scoped-portal-deadlines", ...scope.key],
    enabled: scope.allowed,
    queryFn: async () => {
      const { data, error } = await supabase.from("tasks").select("id,title,due_date,status,priority")
        .eq("tenant_id", scope.tenantId!).eq("client_id", scope.clientId!)
        .not("due_date", "is", null).in("status", ["todo", "in_progress", "awaiting_client", "awaiting_hmrc"])
        .order("due_date", { ascending: true }).limit(50);
      if (error) throw error;
      return data;
    },
  });
  const rows = scope.allowed && query.isSuccess && !query.isError ? query.data : [];
  return <div className="space-y-4 p-3 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-xl font-semibold">Deadlines</h1><p className="text-sm text-muted-foreground">Up to 50 open dated tasks recorded by your practice, earliest first. These are not independently verified regulator obligations.</p></div>
      {scope.allowed && <Button variant="outline" className="min-h-11" disabled={query.isFetching} onClick={() => void query.refetch()}><RefreshCw className="mr-2 h-4 w-4"/>Refresh</Button>}
    </div>
    {!scope.allowed ? <p role="status">{scope.loading ? "Checking client access…" : "Client deadlines are unavailable. Contact your practice if you expect access."}</p>
      : query.isError ? <p role="alert">Deadline records could not be loaded. Refresh to retry.</p>
      : query.isPending ? <p role="status">Loading deadline records…</p>
      : !rows.length ? <p className="rounded-xl border p-6 text-sm">No open dated tasks returned for this client.</p>
      : <div className="space-y-2">{rows.map(row => <Card key={row.id}><CardContent className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center">
        <div className="min-w-0"><p className="break-words font-medium">{row.title}</p><p className="text-xs capitalize text-muted-foreground">{row.priority} priority</p></div>
        <div className="text-sm"><p>{portalDateLabel(row.due_date)}</p><p className="text-xs text-muted-foreground">{portalDeadlineCountdown(row.due_date)}</p></div>
        <div><Badge variant="outline" className="whitespace-normal">{row.status.replace(/_/g, " ")}</Badge></div>
      </CardContent></Card>)}</div>}
  </div>;
}
