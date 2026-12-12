export type WorkspaceAudience = "staff" | "client" | "employee" | "unavailable";
const staffRoles = new Set(["super_admin", "firm_owner", "manager", "staff", "payroll_officer"]);
const clientRoles = new Set(["client_admin", "client_user"]);

/** UI routing only: backend RLS and server authorization remain authoritative. */
export function workspaceAudience(identity: {
  tenantId: string | null;
  userKind: string;
  role: string | null;
}): WorkspaceAudience {
  if (!identity.tenantId?.trim() || !identity.role) return "unavailable";
  if (identity.userKind === "staff" && staffRoles.has(identity.role)) return "staff";
  if (identity.userKind === "portal" && clientRoles.has(identity.role)) return "client";
  if (identity.userKind === "portal" && identity.role === "employee") return "employee";
  return "unavailable";
}
export function workspaceHome(audience: WorkspaceAudience): string | null {
  switch (audience) {
    case "staff": return "/";
    case "client": return "/portal";
    case "employee": return "/employee";
    default: return null;
  }
}
