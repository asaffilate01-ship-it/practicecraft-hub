import { statementTotals, validateTrialBalance } from "./accountsDraftMath";
import { validAccountingDate } from "./bookkeepingHandoff";
import type { TBEntry } from "@/components/accounts/TrialBalanceStep";

export const CT_RATE_SOURCE = "https://www.gov.uk/government/publications/rates-and-allowances-corporation-tax/rates-and-allowances-corporation-tax";
export const CT_RELIEF_SOURCE = "https://www.gov.uk/hmrc-internal-manuals/company-taxation-manual/ctm03925";
export const CT_RULESET = "UK non-ring-fence FY2023–2026; 12 months; no associated companies; checked 2026-11-29";
export type BridgeInputs = { disallowableExpenses: number; capitalAllowances: number; tradingLossesBf: number; otherIncome: number; charitableDonations: number };
export type CtEstimateInputs = { confirmedTaxablePence?: number; augmentedPence?: number; scopeConfirmed?: boolean; evidence?: string };
export const validPence = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

export function draftTaxBridge(entries: readonly TBEntry[], inputs: BridgeInputs, company: boolean) {
  validateTrialBalance(entries);
  const relevant = [inputs.disallowableExpenses, inputs.capitalAllowances, ...(company ? [inputs.tradingLossesBf, inputs.otherIncome, inputs.charitableDonations] : [])];
  if (!relevant.every(validPence)) throw new Error("Check the whole-pence tax adjustment amounts.");
  const totals = statementTotals(entries);
  if (totals.difference !== 0 || ![totals.income, totals.overheads, totals.costOfSales, totals.profit].every(Number.isSafeInteger)) throw new Error("Reconcile the trial balance before calculating the tax bridge.");
  const tradingDraft = totals.profit + inputs.disallowableExpenses - inputs.capitalAllowances;
  const companyDraft = tradingDraft + inputs.otherIncome - inputs.tradingLossesBf - inputs.charitableDonations;
  if (!Number.isSafeInteger(tradingDraft) || (company && !Number.isSafeInteger(companyDraft))) throw new Error("Tax bridge exceeds supported amount range.");
  return { accountingProfit: totals.profit, income: totals.income, expenses: totals.overheads + totals.costOfSales, tradingDraft, bridge: company ? companyDraft : tradingDraft };
}

/** Deliberately restricted: full calendar-month 12-month accounting period
 * within published financial years, ordinary eligible UK company, no associates.
 * Taxable and augmented profits must be supplied by the accountant, not inferred
 * from an unverified accounting-to-tax bridge. Returns a draft estimate only. */
export function estimateCorporationTax(start: string, end: string, inputs: CtEstimateInputs) {
  if (!validAccountingDate(start) || !validAccountingDate(end) || start < "2023-04-01" || end > "2027-03-31" || !start.endsWith("-01")) throw new Error("Estimate supports full-month periods within 1 April 2023 to 31 March 2027.");
  const [year, month] = start.split("-").map(Number);
  const last = new Date(Date.UTC(year + 1, month - 1, 0)).toISOString().slice(0,10);
  if (end !== last) throw new Error("Estimate requires a full 12-month accounting period.");
  if (inputs.scopeConfirmed !== true || !inputs.evidence?.trim()) throw new Error("Confirm eligibility and record the source of the reviewed tax figures.");
  const taxable = inputs.confirmedTaxablePence, augmented = inputs.augmentedPence;
  if (!validPence(taxable) || !validPence(augmented) || augmented < taxable) throw new Error("Enter verified taxable and augmented profits; augmented profits cannot be lower.");
  // BigInt rational arithmetic avoids floating point and rounds the net estimate
  // once to the nearest penny. It is not the statutory form rounding procedure.
  const n = BigInt(taxable), a = BigInt(augmented);
  const rounded = (x: bigint, d: bigint) => Number((x * 2n + d) / (d * 2n));
  const upper = 25_000_000n;
  if (a <= 5_000_000n) return { liabilityPence: rounded(n * 19n,100n), reliefPence: 0, band: "small profits" };
  if (a >= upper) return { liabilityPence: rounded(n * 25n,100n), reliefPence: 0, band: "main rate" };
  const denominator = 200n * a;
  const reliefNumerator = 3n * (upper - a) * n;
  const netNumerator = n * 50n * a - reliefNumerator;
  return { liabilityPence: rounded(netNumerator,denominator), reliefPence: rounded(reliefNumerator,denominator), band: "marginal relief" };
}

export function taxEstimateFingerprint(entries: readonly TBEntry[], start: string, end: string, inputs: BridgeInputs) {
  return JSON.stringify([start,end,entries.map(e=>[e.account_code,e.account_type,e.debit_pence,e.credit_pence,e.adjustment_debit_pence,e.adjustment_credit_pence]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))),inputs.disallowableExpenses,inputs.capitalAllowances,inputs.tradingLossesBf,inputs.otherIncome,inputs.charitableDonations]);
}
