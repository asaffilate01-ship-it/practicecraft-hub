export type FeatureFlags = Record<string, boolean>;
const practiceModules = ["clients", "tasks", "bookkeeping", "vat", "payroll", "accounts", "secretarial", "incorporations", "submissions", "documents", "billing", "kyc_aml", "reports", "practice_mgmt"] as const;

export function recordedModules(status: unknown, modules: unknown): string[] | null {
  if (status !== "active" && status !== "trial") return null;
  if (!Array.isArray(modules) || !modules.every(m => typeof m === "string")) return null;
  return modules;
}

export function practiceFeatureFlags(modules: readonly string[] | null): FeatureFlags {
  return Object.fromEntries(practiceModules.map(m => [m, modules === null ? m === "clients" || m === "tasks" : modules.includes(m)]));
}

export function portalFeatureFlags(role: string | null, modules: readonly string[] | null): FeatureFlags {
  if (role === "employee") return { payslips: true, settings: true };
  if (role !== "client_admin" && role !== "client_user") return {};
  return {
    home: true, deadlines: true, documents: true, messages: true, settings: true,
    invoices: modules?.includes("billing") === true,
    vat: modules?.includes("vat") === true,
    payslips: modules?.includes("payroll") === true,
    submissions: modules?.includes("submissions") === true,
  };
}

/** Only accept the hosted Stripe billing portal, not an arbitrary redirect. */
export function trustedBillingPortalUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "billing.stripe.com" && !url.username && !url.password && !url.port ? url.href : null;
  } catch { return null; }
}
