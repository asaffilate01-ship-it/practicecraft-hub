/** Read the existing Dishbee Hive statement-review CSV, not a transaction or bank feed. */
export const MAX_STATEMENT_BYTES = 64 * 1024;
export const statementHeader = ["report","tenant_id","location_id","vendor_id","snapshot_utc","sample_limited","statement_id","period_start","period_end","currency","gross_pence","commission_pence","recorded_refunds_pence","calculated_net_pence","monthly_brand_fee_pence","review_status"] as const;
const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const quotedRow = /^"(?:[^"\r\n]|"")*"(?:,"(?:[^"\r\n]|"")*")*$/;
const maxMinor = 1_000_000_000_000;
type StatementPeriod = { id: string; start: string; end: string; gross: number|null; commission: number|null; refunds: number|null; net: number|null; fee: number|null; needsReview: boolean; overlaps: boolean };
export type StatementEvidence = { ok: true; snapshot: string; limited: boolean; periods: StatementPeriod[]; companyReference: string; venueReference: string; tenantReference: string } | { ok: false; error: string };
function fail(error: string): StatementEvidence { return { ok: false, error }; }
function split(line: string): string[] | null {
  if (!quotedRow.test(line)) return null;
  return Array.from(line.matchAll(/"((?:[^"\r\n]|"")*)"/g), match => match[1].replaceAll('""','"'));
}
function validDate(date: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && !date.startsWith("0000") && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10) === date;
}
function amount(value: string): number|null|undefined {
  if (value === "") return null;
  if (!/^(0|[1-9]\d{0,12})$/.test(value)) return undefined;
  const n = Number(value);
  return Number.isSafeInteger(n) && n <= maxMinor ? n : undefined;
}
export function inspectDishbeeStatement(raw: string): StatementEvidence {
  if (new TextEncoder().encode(raw).length > MAX_STATEMENT_BYTES) return fail("Statement file exceeds 64 KiB.");
  const lines = raw.replace(/^\uFEFF/,"").replace(/\r\n/g,"\n").replace(/\n$/,"").split("\n");
  if (lines.length < 2 || lines.length > 13 || JSON.stringify(split(lines[0])) !== JSON.stringify(statementHeader)) return fail("Use the Dishbee Hive statement review CSV with 1 to 12 periods.");
  const periods: StatementPeriod[] = [], ids = new Set<string>(), ranges = new Set<string>();
  let scope: string[] | undefined;
  for (let i=1;i<lines.length;i++) {
    const c = split(lines[i]);
    const bad = (reason: string) => fail("Statement row " + i + ": " + reason);
    if (!c || c.length !== statementHeader.length) return bad("Unexpected CSV format.");
    const [report,tenant,venue,vendor,checked,limited,id,start,end,currency,grossRaw,commissionRaw,refundsRaw,netRaw,feeRaw,status] = c;
    if (report !== "recorded_calculation_not_payout" || currency !== "GBP" || ![tenant,venue,vendor,id].every(v=>idPattern.test(v)) || !["true","false"].includes(limited) || !["needs_review","calculation_reconciles"].includes(status)) return bad("Unsupported report, currency or reference.");
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(checked) || !Number.isFinite(Date.parse(checked)) || new Date(checked).toISOString() !== checked) return bad("Invalid snapshot timestamp.");
    const current = [tenant,venue,vendor,checked,limited];
    if (scope && JSON.stringify(scope) !== JSON.stringify(current)) return bad("Mixed company, venue, snapshot or coverage.");
    scope = current;
    if (!validDate(start) || !validDate(end) || start>end || ids.has(id) || ranges.has(start+":"+end)) return bad("Invalid or repeated statement period.");
    ids.add(id); ranges.add(start+":"+end);
    const gross=amount(grossRaw), commission=amount(commissionRaw), refunds=amount(refundsRaw), net=amount(netRaw), fee=amount(feeRaw);
    if (gross===undefined || commission===undefined || refunds===undefined || net===undefined || fee===undefined) return bad("Amounts must be bounded nonnegative whole pence or blank.");
    const needsReview=status==="needs_review";
    if (needsReview ? net!==null : gross===null || commission===null || refunds===null || net===null || fee===null || commission>gross || refunds>gross-commission || net!==gross-commission-refunds) return bad("Recorded net and review status are inconsistent.");
    periods.push({id,start,end,gross,commission,refunds,net,fee,needsReview,overlaps:false});
  }
  for (const period of periods) period.overlaps = periods.some(other=>other.id!==period.id && other.start<=period.end && period.start<=other.end);
  return {ok:true,snapshot:scope![3],limited:scope![4]==="true",periods,tenantReference:scope![0],venueReference:scope![1],companyReference:scope![2]};
}
