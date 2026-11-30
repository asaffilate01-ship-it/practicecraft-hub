import { validAccountingDate } from "./bookkeepingHandoff";

const standards = ["FRS 102 1A", "FRS 105", "FRS 102"] as const;
export function buildCt600Period(input: {tenantId:string;clientId:string;start:string;end:string;standard:string}) {
  if (!input.tenantId.trim() || !input.clientId.trim()) throw new Error("Choose an authorised company");
  if (!validAccountingDate(input.start) || !validAccountingDate(input.end) || input.start > input.end) throw new Error("Enter a valid accounting period");
  if (!standards.some(s=>s===input.standard)) throw new Error("Choose a supported accounts standard");
  return {
    tenant_id:input.tenantId,
    client_id:input.clientId,
    period_start:input.start,
    period_end:input.end,
    period_type:"ct600" as const,
    accounts_standard:input.standard,
    filing_deadline:null,
    status:"open" as const,
    ct600_status:"not_started" as const,
  };
}
