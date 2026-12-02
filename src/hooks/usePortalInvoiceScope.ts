import {useQuery} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
import {useAuth} from "@/contexts/AuthContext";
import {usePermissions} from "@/hooks/usePermissions";
import {useFeatures} from "@/portal/features/FeaturesProvider";

export function usePortalInvoiceScope(){
  const {user}=useAuth();
  const {tenantId,userKind,role,loading}=usePermissions();
  const features=useFeatures();
  const eligible=!!user&&!!tenantId&&!loading&&userKind==="portal"&&["client_admin","client_user"].includes(role??"")&&features.invoices===true;
  const membership=useQuery({
    queryKey:["portal-invoice-membership",tenantId,user?.id,role,eligible],
    enabled:eligible,
    queryFn:async()=>{
      const result=await supabase.from("portal_users").select("client_id,tenant_id,portal_role").eq("tenant_id",tenantId!).eq("user_id",user!.id).eq("status","active").eq("portal_role",role!).single();
      if(result.error||!result.data?.client_id||result.data.tenant_id!==tenantId)throw new Error("Client membership unavailable");
      return result.data;
    }
  });
  const clientId=eligible&&membership.isSuccess&&!membership.isError?membership.data.client_id:null;
  return {tenantId,userId:user?.id,role,clientId,allowed:eligible&&!!clientId,loading:loading||(eligible&&membership.isPending),membership};
}
