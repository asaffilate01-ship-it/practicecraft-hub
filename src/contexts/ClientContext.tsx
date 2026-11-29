import React, { createContext, useContext, useState, useCallback, useEffect } from "react";
import {useAuth} from "./AuthContext";
import {usePermissions} from "@/hooks/usePermissions";
import {clientSessionScope,visibleClientSelection,type ScopedClientSelection} from "@/lib/clientWorkspaceNavigation";

interface ClientContextType {
  selectedClientId: string | null;
  selectedClientName: string | null;
  selectClient: (id: string, name: string) => void;
  clearClient: () => void;
}

const ClientContext = createContext<ClientContextType>({
  selectedClientId: null,selectedClientName:null,selectClient:()=>{},clearClient:()=>{},
});
export function useClientContext(){return useContext(ClientContext);}

export function ClientContextProvider({children}:{children:React.ReactNode}){
  const {user,loading:authLoading}=useAuth();
  const {tenantId,userKind,role,loading,can}=usePermissions();
  const scope=clientSessionScope(user?.id,tenantId,role,!authLoading&&!loading&&userKind==="staff"&&can("clients","view"));
  const [selection,setSelection]=useState<ScopedClientSelection|null>(null);
  const visible=visibleClientSelection(selection,scope);
  useEffect(()=>{
    // Retire the historical identity-unscoped cache; do not persist client names.
    try{sessionStorage.removeItem("selected_client_id");sessionStorage.removeItem("selected_client_name");}catch{/* storage may be disabled */}
  },[]);
  useEffect(()=>{setSelection(previous=>previous?.scope===scope?previous:null);},[scope]);
  const selectClient=useCallback((id:string,name:string)=>{
    if(!scope||!id||!name.trim())return;
    setSelection(previous=>previous?.scope===scope&&previous.id===id&&previous.name===name?previous:{scope,id,name});
  },[scope]);
  const clearClient=useCallback(()=>setSelection(null),[]);
  return <ClientContext.Provider value={{selectedClientId:visible?.id??null,selectedClientName:visible?.name??null,selectClient,clearClient}}>{children}</ClientContext.Provider>;
}
