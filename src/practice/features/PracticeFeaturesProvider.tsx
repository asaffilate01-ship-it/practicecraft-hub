import React, { createContext, useContext } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { usePermissions } from "@/hooks/usePermissions";
import { useAuth } from "@/contexts/AuthContext";
import { recordedModules, practiceFeatureFlags, type FeatureFlags } from "@/lib/subscriptionEntitlements";

const Ctx = createContext<FeatureFlags>({});
export function usePracticeFeatures(): FeatureFlags { return useContext(Ctx); }

/** Navigation entitlements are separate from database authorisation. */
export function PracticeFeaturesProvider({ children }: { children: React.ReactNode }) {
  const { tenantId, userKind, role, loading } = usePermissions();
  const { user } = useAuth();
  const allowed = !!user && !!tenantId && !!role && !loading && userKind === "staff";
  const query = useQuery({
    queryKey: ["tenant-features", tenantId, user?.id, role, allowed],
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
  // Keep basic staff navigation, but never expose optional modules on lookup errors.
  const resolved = allowed ? practiceFeatureFlags(query.isSuccess && !query.isError ? query.data : null) : {};
  return <Ctx.Provider value={resolved}>{children}</Ctx.Provider>;
}
