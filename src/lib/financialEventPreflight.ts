/** V1 is a local, read-only import contract, NOT an authenticated ledger API. */
export const financialSources = ["meal-deck", "dishbee", "unipathway", "stockrelay", "zoryn-pay", "stripe", "adyen", "sumup"] as const;
export const financialKinds = ["sale", "refund", "processing-fee", "settlement"] as const;
type Source = typeof financialSources[number];
type Kind = typeof financialKinds[number];
export type FinancialEvent = {
  version: 1;
  source: Source;
  source_account: string;
  event_id: string;
  kind: Kind;
  accounting_date: string;
  currency: "GBP";
  gross_minor: number;
  net_minor: number;
  tax_minor: number;
};
export const MAX_FINANCIAL_FILE_BYTES = 256 * 1024;
const MAX_EVENTS = 1000;
const MAX_MINOR = 1_000_000_000_000;
const fields = ["version", "source", "source_account", "event_id", "kind", "accounting_date", "currency", "gross_minor", "net_minor", "tax_minor"].sort();
const identifier = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
function validDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
function validAmount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= MAX_MINOR;
}
type Summary = { count: number; gross_minor: number; net_minor: number; tax_minor: number };
export type FinancialPreflight = { ok: true; count: number; source: Source; first_date: string; last_date: string; summary: Record<Kind, Summary> } | { ok: false; errors: string[] };
const rejected = (message: string): FinancialPreflight => ({ ok: false, errors: [message] });
/** Input IDs identify source records only. A receiving server must independently map tenant, legal entity and authority. */
export function inspectFinancialEvents(raw: string): FinancialPreflight {
  if (new TextEncoder().encode(raw).length > MAX_FINANCIAL_FILE_BYTES) return rejected("File exceeds 256 KiB.");
  let rows: unknown;
  try { rows = JSON.parse(raw); } catch { return rejected("Invalid JSON."); }
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > MAX_EVENTS) return rejected("Provide an array of 1 to 1,000 events.");
  const summary = Object.fromEntries(financialKinds.map(kind => [kind, { count: 0, gross_minor: 0, net_minor: 0, tax_minor: 0 }])) as Record<Kind, Summary>;
  const seen = new Set<string>();
  let source: Source | undefined;
  let account: string | undefined;
  let first = "", last = "";
  for (let i = 0; i < rows.length; i++) {
    const bad = (reason: string) => rejected("Event " + (i + 1) + ": " + reason);
    const row: unknown = rows[i];
    if (!row || typeof row !== "object" || Array.isArray(row) ||
        Object.keys(row).sort().join("|") !== fields.join("|")) return bad("Unexpected or missing fields.");
    const e = row as Record<string, unknown>;
    if (e.version !== 1 || e.currency !== "GBP" ||
        !financialSources.includes(e.source as Source) || !financialKinds.includes(e.kind as Kind)) return bad("Unsupported version, source, event kind or currency.");
    if (typeof e.source_account !== "string" || !identifier.test(e.source_account) ||
        typeof e.event_id !== "string" || !identifier.test(e.event_id)) return bad("Invalid opaque identifier.");
    if (!validDate(e.accounting_date)) return bad("Invalid accounting date.");
    if (!validAmount(e.gross_minor) || !validAmount(e.net_minor) || !validAmount(e.tax_minor) ||
        e.gross_minor === 0 || e.gross_minor !== e.net_minor + e.tax_minor) return bad("Amounts must be positive gross and nonnegative whole pence; gross must equal net plus tax.");
    if (e.kind === "settlement" && e.tax_minor !== 0) return bad("A settlement must not assert a tax amount.");
    if (source !== undefined && (e.source !== source || e.source_account !== account)) return bad("Mixed source accounts are not accepted in one batch.");
    source = e.source as Source;
    account = e.source_account;
    if (seen.has(e.event_id)) return bad("Repeated source event identifier; reconcile duplicates before retrying.");
    seen.add(e.event_id);
    const total = summary[e.kind as Kind];
    total.count++;
    total.gross_minor += e.gross_minor;
    total.net_minor += e.net_minor;
    total.tax_minor += e.tax_minor;
    if (!Number.isSafeInteger(total.gross_minor) || !Number.isSafeInteger(total.net_minor) || !Number.isSafeInteger(total.tax_minor)) return bad("Total exceeds supported precision.");
    first = !first || e.accounting_date < first ? e.accounting_date : first;
    last = !last || e.accounting_date > last ? e.accounting_date : last;
  }
  return { ok: true, count: rows.length, source: source!, first_date: first, last_date: last, summary };
}
