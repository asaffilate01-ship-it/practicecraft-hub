import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { usePermissions } from "@/hooks/usePermissions";
import { useFeatures } from "@/portal/features/FeaturesProvider";
import { resolvePortalClient } from "@/lib/portalRecordScope";

/** Client-side scoping is defense in depth; backend RLS remains authoritative. */
export function usePortalClientRecordScope(feature: "deadlines" | "submissions" | "vat") {
  const { user } = useAuth();
  const { tenantId, role, userKind, loading } = usePermissions();
  const features = useFeatures();
  const eligible = !!user && !!tenantId && !loading && userKind === "portal" && (role === "client_admin" || role === "client_user") && features[feature] === true;
  const membership = useQuery({
    queryKey: ["portal-record-membership", tenantId, user?.id, role, eligible],
    enabled: eligible,
    queryFn: async () => {
      const { data, error } = await supabase.from("portal_users")
        .select("client_id,tenant_id,portal_role")
        .eq("tenant_id", tenantId!).eq("user_id", user!.id).eq("portal_role", role!).eq("status", "active").single();
      if (error || !resolvePortalClient(data, tenantId, role)) throw new Error("Active client membership unavailable");
      return data;
    },
  });
  const clientId = eligible && membership.isSuccess && !membership.isError ? resolvePortalClient(membership.data, tenantId, role) : null;
  const allowed = eligible && !!clientId;
  return { tenantId, clientId, allowed, loading: loading || (eligible && membership.isPending), key: [tenantId, user?.id, role, clientId, allowed] as const, retry: () => void membership.refetch() };
}
