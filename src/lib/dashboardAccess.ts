import { canUseModule, type StaffRole } from "@/practice/auth/staffSession";

export type DashboardAccess = {
  clients: boolean;
  tasks: boolean;
  vat: boolean;
  accounts: boolean;
  billing: boolean;
  reports: boolean;
};

export function dashboardAccess({ staff, loading, role, can, features }: {
  staff: boolean;
  loading: boolean;
  role: StaffRole;
  can: (module: string, action: string) => boolean;
  features: Readonly<Record<string, boolean>>;
}): DashboardAccess {
  const allowed = (module: string) => staff && !loading && can(module, "view")
    && features[module] === true && canUseModule(role, module);
  return {
    clients: allowed("clients"),
    tasks: allowed("tasks"),
    vat: allowed("vat"),
    accounts: allowed("accounts"),
    billing: allowed("billing"),
    reports: allowed("reports"),
  };
}

export function verifiedCount(response: { count: number | null; error: unknown }): number {
  if (response.error) throw response.error;
  if (response.count == null || !Number.isSafeInteger(response.count) || response.count < 0) {
    throw new Error("Dashboard count unavailable");
  }
  return response.count;
}

export function checklistCompletion(completed: number, total: number): number | null {
  if (total === 0) return null;
  if (completed > total || completed < 0) throw new Error("Inconsistent checklist counts");
  return Math.round(completed / total * 100);
}
