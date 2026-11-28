import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { PERMISSION_CATALOG } from "@/rbac/permissionCatalog";
import { can as hasPermission, type PermissionsJSON } from "@/rbac/permissionUtils";

/** Maps app_role enum → roles.name in the tenant roles table */
const ROLE_ENUM_TO_NAME: Record<string, string> = {
  super_admin: "Firm Owner",
  firm_owner: "Firm Owner",
  manager: "Manager",
  staff: "Staff Accountant",
  payroll_officer: "Payroll Officer",
  client_user: "Client User",
  employee: "Employee User",
};

export type UserKind = "staff" | "portal" | "unknown";

export interface UsePermissionsResult {
  /** Check if the user has a specific module.action permission */
  can: (module: string, action: string) => boolean;
  /** The full permissions JSON object */
  permissions: PermissionsJSON | null;
  /** The user's app_role enum value (staff) or portal_role (portal) */
  role: string | null;
  /** The user's tenant_id */
  tenantId: string | null;
  /** Whether permissions are still loading */
  loading: boolean;
  /** Whether the user is staff, portal, or unknown */
  userKind: UserKind;
}

export function usePermissions(): UsePermissionsResult {
  const { user } = useAuth();

  // Step 1: Detect user type using the RPC (handles both staff & portal)
  const { data: identityData, isLoading: loadingType, isError: identityError } = useQuery({
    queryKey: ["user-type-permissions", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_user_type", {
        _user_id: user!.id,
      });
      if (error) throw error;
      return data as any;
    },
    enabled: !!user,
    staleTime: 5 * 60_000,
  });

  const userType = !identityError && user ? identityData : null;
  const isStaff = userType?.is_staff === true;
  const isPortal = userType?.is_portal === true;
  // Bind role to this practice: the legacy identity RPC returns the first
  // membership and is not sufficient for users with more than one membership.
  const { data: membership, isLoading: loadingMembership, isError: membershipError } = useQuery({
    queryKey: ['practice-membership', user?.id, userType?.staff_tenant_id],
    queryFn: async () => {
      const { data, error } = await supabase.from('user_roles').select('role')
        .eq('user_id', user!.id).eq('tenant_id', userType.staff_tenant_id).maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: isStaff && !!user && !!userType?.staff_tenant_id,
    staleTime: 5 * 60_000,
  });
  const candidateRole = !membershipError ? membership?.role : null;
  const appRole = candidateRole && ["super_admin", "firm_owner", "manager", "staff", "payroll_officer"].includes(candidateRole) ? candidateRole : null;
  const portalRole = userType?.portal_role as string | null;
  const tenantId = (isStaff ? userType?.staff_tenant_id : userType?.portal_tenant_id) as string | null;

  const userKind: UserKind = isStaff ? "staff" : isPortal ? "portal" : "unknown";

  // Step 2: For staff users, get role permissions from the roles table
  const { data: permissionData, isLoading: loadingPermissions, isError: permissionError } = useQuery({
    queryKey: ["role-permissions", tenantId, appRole, user?.id],
    queryFn: async () => {
      const roleName = ROLE_ENUM_TO_NAME[appRole!];
      if (!roleName) throw new Error("Unknown staff role");

      const { data, error } = await supabase
        .from("roles")
        .select("permissions_json")
        .eq("tenant_id", tenantId!)
        .eq("name", roleName)
        .limit(1)
        .single();

      if (error) throw error;

      return data.permissions_json as PermissionsJSON;
    },
    enabled: isStaff && !!tenantId && !!appRole && appRole !== "firm_owner" && appRole !== "super_admin",
    staleTime: 5 * 60_000,
  });

  const permissions = !permissionError && appRole ? permissionData : null;
  const can = (module: string, action: string): boolean => {
    if (!user || !tenantId || identityError || !Object.prototype.hasOwnProperty.call(PERMISSION_CATALOG, module) || !PERMISSION_CATALOG[module].includes(action)) return false;
    // Staff: firm_owner / super_admin → full access to all known modules
    if (isStaff && (appRole === "super_admin" || appRole === "firm_owner")) {
      return PERMISSION_CATALOG[module]?.includes(action) ?? false;
    }

    // Staff: other roles → check permissions JSON
    if (isStaff) {
      return !!appRole && hasPermission(permissions, module, action);
    }

    // Portal users: only allow portal-specific modules
    if (isPortal) {
      if (portalRole === "employee") {
        // Employees can only see payslips and settings
        return (module === "employee_portal" || module === "payslips") && action === "view";
      }
      if (portalRole !== "client_admin" && portalRole !== "client_user") return false;
      // client_admin / client_user: portal modules
      const portalModules = ["client_portal", "portal", "documents", "messages", "payslips"];
      return portalModules.includes(module) && (action === "view" || action === "upload");
    }

    return false;
  };

  return {
    can,
    permissions: permissions ?? null,
    role: isStaff ? appRole : portalRole,
    tenantId,
    loading: loadingType || (isStaff && (loadingMembership || loadingPermissions)),
    userKind,
  };
}
