import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { usePermissions } from "@/hooks/usePermissions";
import { useClientContext } from "@/contexts/ClientContext";

export function useSpecialistClient(kind:"charity"|"partnership") {
  const {user}=useAuth();
  const {tenantId,userKind,loading,can}=usePermissions();
  const {selectedClientId,selectClient}=useClientContext();
  const [params,setParams]=useSearchParams();
  const allowed=!!user&&!!tenantId&&!loading&&userKind==="staff"&&can("accounts","view");
  const mayPrepare=allowed&&can("accounts","prepare");
  const clients=useQuery({
    queryKey:["specialist-clients",kind,tenantId,user?.id,allowed],
    enabled:allowed,
    queryFn:async()=>{
      const result=await supabase.from("clients").select("id,legal_name,entity_type,status",{count:"exact"}).eq("tenant_id",tenantId!)
        .in("entity_type",kind==="charity"?["charity"]:["partnership","llp"]).order("legal_name").limit(500);
      if(result.error||result.count==null||result.data.length!==result.count)throw new Error("Complete client list unavailable.");
      return result.data;
    },
  });
  const requestedClient=params.get("client");
  const chosenId=selectedClientId||requestedClient||"";
  const ready=allowed&&clients.isSuccess&&!clients.isError;
  const options=ready?clients.data:[];
  const selected=options.find(c=>c.id===chosenId);
  const clientId=selected?.id??"";
  const scopeKey=[tenantId,user?.id,clientId].join(":");
  const chooseClient=(id:string)=>{
    const client=options.find(c=>c.id===id);
    if(!allowed||!client)return;
    selectClient(client.id,client.legal_name);
    setParams({client:id});
  };
  const periods=useQuery({
    queryKey:["specialist-periods",tenantId,user?.id,clientId,kind,allowed],
    enabled:allowed&&!!clientId,
    queryFn:async()=>{
      const result=await supabase.from("accounts_periods").select("id,period_start,period_end,status,period_type,accounts_standard",{count:"exact"}).eq("tenant_id",tenantId!).eq("client_id",clientId).order("period_end",{ascending:false}).limit(250);
      if(result.error||result.count==null||result.data.length!==result.count)throw new Error("Complete accounting period list unavailable.");
      return result.data;
    },
  });
  const periodOptions=allowed&&clientId&&periods.isSuccess&&!periods.isError?periods.data:[];
  const requestedPeriod=periodOptions.find(p=>p.id===params.get("period"));
  async function confirmWrite(){
    if(!mayPrepare||!user||!tenantId||!selected||selected.status!=="active")throw new Error("An authorised active client is required.");
    const identity=await supabase.auth.getUser();
    if(identity.error||identity.data.user?.id!==user.id)throw new Error("Session changed; sign in again.");
    const fresh=await supabase.from("clients").select("id").eq("tenant_id",tenantId).eq("id",clientId).eq("entity_type",selected.entity_type).eq("status","active").single();
    if(fresh.error||!fresh.data)throw new Error("Client scope could not be revalidated.");
  }
  return {tenantId,user,loading,allowed,mayPrepare,clientId,selected,clients,options,chooseClient,scopeKey,periods,periodOptions,requestedPeriod,confirmWrite};
}
