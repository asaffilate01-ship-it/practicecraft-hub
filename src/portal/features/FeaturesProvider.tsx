import React, { createContext, useContext } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { usePermissions } from "@/hooks/usePermissions";
import { useAuth } from "@/contexts/AuthContext";
import { recordedModules, portalFeatureFlags, type FeatureFlags } from "@/lib/subscriptionEntitlements";

const FeaturesCtx = createContext<FeatureFlags>({});
export function useFeatures() { return useContext(FeaturesCtx); }

/** Optional portal navigation is enabled only by an explicitly recorded plan. */
export function FeaturesProvider({ children }: { children: React.ReactNode }) {
  const { tenantId, userKind, role, loading } = usePermissions();
  const { user } = useAuth();
  const allowed = !!user && !!tenantId && !loading && userKind === "portal" && (role === "client_admin" || role === "client_user");
  const query = useQuery({
    queryKey: ["portal-features", tenantId, user?.id, role, allowed],
    enabled: allowed,
    queryFn: async () => {
      const { data, error } = await supabase.from("tenant_subscriptions")
        .select("status, subscription_plans(allowed_modules)")
        .eq("tenant_id", tenantId!).in("status", ["active", "trial"]).maybeSingle();
      if (error) throw error;
      return recordedModules(data?.status, data?.subscription_plans?.allowed_modules);
    },
    staleTime: 60_000,
  });
  const resolvedRole = !loading && user && tenantId && userKind === "portal" ? role : null;
  const modules = allowed && query.isSuccess && !query.isError ? query.data : null;
  return <FeaturesCtx.Provider value={portalFeatureFlags(resolvedRole, modules)}>{children}</FeaturesCtx.Provider>;
}
