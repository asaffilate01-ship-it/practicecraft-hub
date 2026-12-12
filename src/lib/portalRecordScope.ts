import { londonAccountingDate, validAccountingDate } from "./bookkeepingHandoff";

export type PortalMembership = { client_id: string | null; tenant_id: string; portal_role: string };
export function resolvePortalClient(membership: PortalMembership | null | undefined, tenantId: string | null, role: string | null): string | null {
  if (!tenantId || (role !== "client_admin" && role !== "client_user")) return null;
  if (!membership || membership.tenant_id !== tenantId || membership.portal_role !== role || !membership.client_id) return null;
  return membership.client_id;
}
export function portalDateLabel(value: string | null | undefined): string {
  if (!value || !validAccountingDate(value)) return "Not recorded";
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(value + "T00:00:00Z"));
}
export function portalTimestampLabel(value: string | null | undefined): string {
  if (!value || !Number.isFinite(Date.parse(value))) return "Not recorded";
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" }).format(new Date(value));
}
export function portalDeadlineCountdown(value: string | null | undefined, now: Date = new Date()): string {
  if (!value || !validAccountingDate(value) || !Number.isFinite(now.getTime())) return "Due date not recorded";
  const days = (Date.parse(value) - Date.parse(londonAccountingDate(now))) / 86400000;
  return days < 0 ? Math.abs(days) + "d overdue" : days === 0 ? "Due today" : days + "d remaining";
}
export function recordedVatAmount(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value) ? new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(value) : "Not recorded";
}
