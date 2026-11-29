import {useAuth} from "@/contexts/AuthContext";
import {usePermissions} from "@/hooks/usePermissions";
import {usePracticeFeatures} from "@/practice/features/PracticeFeaturesProvider";
import {buildStaffSession} from "@/practice/auth/staffSession";
import {isPracticeAdministrator} from "@/lib/tenantAdminSummary";
import {visibleWorkspaces,type NavigationAccess} from "@/lib/practiceNavigation";

export function useWorkspaceNavigation(){
  const {user}=useAuth();
  const {tenantId,userKind,loading,role,can}=usePermissions();
  const features=usePracticeFeatures();
  const access:NavigationAccess={can,features,role:buildStaffSession(role,null,null).role,staff:!!user&&!!tenantId&&!!role&&!loading&&userKind==="staff",administrator:isPracticeAdministrator({userId:user?.id,tenantId,role,userKind,loading,canViewSettings:can("settings","view")})};
  const workspaces=visibleWorkspaces(access);
  return {user,tenantId,loading,access,workspaces,hasWorkspace:(path:string)=>workspaces.some(item=>item.url===path)};
}
