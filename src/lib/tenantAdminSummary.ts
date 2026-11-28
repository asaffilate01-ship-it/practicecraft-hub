export type UsageDisplay = { label: string; detail: string; percent: number | null; nearLimit: boolean };

export function describeTenantUsage(count: number | null | undefined, limit: number | null | undefined): UsageDisplay {
  if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 0 ||
      typeof limit !== "number" || !Number.isSafeInteger(limit) || (limit < 0 && limit !== -1)) {
    return { label: "—", detail: "Usage unavailable", percent: null, nearLimit: false };
  }
  if (limit === -1 || limit >= 999999) {
    return { label: String(count), detail: "Unlimited plan allowance", percent: null, nearLimit: false };
  }
  if (limit === 0) {
    return { label: `${count} / 0`, detail: count ? "Above plan allowance" : "No allowance", percent: count ? 100 : 0, nearLimit: count > 0 };
  }
  const ratio = count / limit * 100;
  return { label: `${count} / ${limit}`, detail: ratio > 100 ? "Above plan allowance" : `${Math.round(ratio)}% used`, percent: Math.min(ratio, 100), nearLimit: ratio >= 90 };
}

export function isPracticeAdministrator(input: { userId?: string | null; tenantId?: string | null; role: string | null; userKind: string; loading: boolean; canViewSettings: boolean }): boolean {
  return !!input.userId && !!input.tenantId && !input.loading && input.userKind === "staff" &&
    input.canViewSettings && (input.role === "firm_owner" || input.role === "super_admin");
}
