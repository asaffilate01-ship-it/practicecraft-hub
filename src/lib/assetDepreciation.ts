import type { FixedAsset } from "@/components/accounts/FixedAssetScheduleStep";
import type { TBEntry } from "@/components/accounts/TrialBalanceStep";
import { validAccountingDate } from "./bookkeepingHandoff";

const DAY = 86_400_000;
const day = (date: string) => Date.parse(date + "T00:00:00Z");
const money = (amount: number) => Number.isSafeInteger(amount) && amount >= 0;
const marker = "[Asset schedule depreciation draft]";
export type AssetCalculation = {
  openingCost: number; additions: number; openingDepreciation: number; charge: number;
  disposalCost: number; disposalDepreciation: number; proceeds: number;
  closingCost: number; closingDepreciation: number; closingNBV: number; disposalGain: number;
};

/** Explicit daily policy: actual days in each calendar year, from available-for-use
 * inclusive to disposal exclusive. Draft only; no tax allowances are inferred. */
export function calculateAsset(asset: FixedAsset, start: string, end: string): AssetCalculation {
  if (!validAccountingDate(start) || !validAccountingDate(end) || end < start || start < "1900-01-01" || end > "9998-12-31" || day(end) - day(start) > 3660 * DAY) throw new Error("Invalid accounting period");
  if (!asset.description.trim() || !validAccountingDate(asset.acquisitionDate) || !asset.availableForUseDate || !validAccountingDate(asset.availableForUseDate) || asset.availableForUseDate < asset.acquisitionDate) throw new Error("Record the asset description, acquisition and available-for-use dates");
  if (asset.acquisitionDate > end) throw new Error("Acquisition is after the accounting period");
  if (![asset.costPence, asset.residualPence, asset.bfDepreciationPence, asset.disposalPence].every(money) || asset.costPence <= 0 || asset.residualPence > asset.costPence || asset.bfDepreciationPence > asset.costPence - asset.residualPence) throw new Error("Check cost, residual value and brought-forward depreciation");
  if ((asset.acquisitionDate >= start || asset.availableForUseDate >= start) && asset.bfDepreciationPence !== 0) throw new Error("New or not-yet-available assets cannot have brought-forward depreciation");
  if (asset.depreciationMethod === "aia") throw new Error("AIA is a tax allowance, not a book depreciation method. Select an accounting method.");
  if (!asset.policyNote?.trim()) throw new Error("Document the depreciation policy and confirm the dates");
  if (asset.depreciationMethod === "straight_line" && (!Number.isFinite(asset.usefulLifeYears) || asset.usefulLifeYears <= 0 || asset.usefulLifeYears > 200)) throw new Error("Enter a valid useful life");
  if (asset.depreciationMethod === "reducing_balance" && (!Number.isFinite(asset.rbRate) || asset.rbRate <= 0 || asset.rbRate > 100)) throw new Error("Enter a reducing-balance rate between 0 and 100%");
  if (!["straight_line","reducing_balance","none"].includes(asset.depreciationMethod)) throw new Error("Select a supported depreciation method");
  if (asset.disposalDate && (!validAccountingDate(asset.disposalDate) || asset.disposalDate < start || asset.disposalDate > end || asset.disposalDate < asset.acquisitionDate)) throw new Error("Disposal date must fall in the accounting period and follow acquisition");
  if (!asset.disposalDate && asset.disposalPence !== 0) throw new Error("Disposal proceeds require a disposal date");
  const disposed = !!asset.disposalDate;
  let cursor = Math.max(day(start), day(asset.availableForUseDate));
  const stop = disposed ? day(asset.disposalDate) : day(end) + DAY;
  let fraction = 0;
  while (cursor < stop) {
    const year = new Date(cursor).getUTCFullYear();
    const y0 = Date.UTC(year, 0, 1), y1 = Date.UTC(year + 1, 0, 1);
    const next = Math.min(stop, y1);
    fraction += (next - cursor) / (y1 - y0);
    cursor = next;
  }
  const nbv = asset.costPence - asset.bfDepreciationPence;
  const annual = asset.depreciationMethod === "straight_line" ? (asset.costPence - asset.residualPence) / asset.usefulLifeYears : asset.depreciationMethod === "reducing_balance" ? nbv * asset.rbRate / 100 : 0;
  const charge = Math.max(0, Math.min(nbv - asset.residualPence, Math.round(annual * fraction)));
  const depreciation = asset.bfDepreciationPence + charge;
  return {
    openingCost: asset.acquisitionDate < start ? asset.costPence : 0,
    additions: asset.acquisitionDate >= start ? asset.costPence : 0,
    openingDepreciation: asset.bfDepreciationPence, charge,
    disposalCost: disposed ? asset.costPence : 0, disposalDepreciation: disposed ? depreciation : 0,
    proceeds: disposed ? asset.disposalPence : 0,
    closingCost: disposed ? 0 : asset.costPence, closingDepreciation: disposed ? 0 : depreciation,
    closingNBV: disposed ? 0 : asset.costPence - depreciation,
    disposalGain: disposed ? asset.disposalPence - (asset.costPence - depreciation) : 0,
  };
}

export function assetSchedule(assets: readonly FixedAsset[], start: string, end: string) {
  const rows = assets.map(asset => {
    try { return { asset, value: calculateAsset(asset,start,end), error: null }; }
    catch (error) { return { asset, value: null, error: error instanceof Error ? error.message : "Invalid asset data" }; }
  });
  const fields = ["openingCost","additions","openingDepreciation","charge","disposalCost","disposalDepreciation","proceeds","closingCost","closingDepreciation","closingNBV","disposalGain"] as const;
  const totals = Object.fromEntries(fields.map(field => [field, rows.reduce((n,row) => n + (row.value?.[field] ?? 0),0)])) as AssetCalculation;
  const valid = rows.every(row => row.value !== null) && Object.values(totals).every(Number.isSafeInteger) && new Set(assets.map(a => a.id)).size === assets.length;
  return { rows, valid, totals: valid ? totals : null };
}

/** Apply once to an explicitly selected expense and contra-asset account.
 * Do not post a general ledger journal, overwrite adjustments or assume that
 * existing depreciation should be duplicated. Disposals remain manual. */
export function applyDepreciationDraft(entries: readonly TBEntry[], charge: number, expenseCode: string, contraCode: string): TBEntry[] {
  if (!money(charge) || charge === 0) throw new Error("A valid positive schedule charge is required");
  if (entries.some(e => e.adjustment_notes?.includes(marker))) throw new Error("A depreciation draft already exists. Reconcile it manually before changing the schedule.");
  const expense = entries.filter(e => e.account_code === expenseCode);
  const contra = entries.filter(e => e.account_code === contraCode);
  if (expense.length !== 1 || contra.length !== 1 || expenseCode === contraCode || expense[0].account_type !== "expense" || contra[0].account_type !== "asset") throw new Error("Choose distinct existing expense and accumulated-depreciation asset accounts");
  const [dr] = expense, [cr] = contra;
  if (dr.debit_pence !== 0 || dr.credit_pence !== 0 || [dr,cr].some(e => e.adjustment_debit_pence !== 0 || e.adjustment_credit_pence !== 0 || e.adjustment_notes?.trim())) throw new Error("Existing depreciation or adjustments must be reconciled manually; nothing was changed");
  return entries.map(e => e === dr ? { ...e, adjustment_debit_pence: charge, adjustment_notes: marker } : e === cr ? { ...e, adjustment_credit_pence: charge, adjustment_notes: marker } : { ...e });
}

export function validateDepreciationDraft(entries: readonly TBEntry[], charge: number) {
  const rows = entries.filter(e => e.adjustment_notes?.includes(marker));
  if (!rows.length) return;
  const debit = rows.filter(e => e.account_type === "expense" && e.adjustment_debit_pence === charge && e.adjustment_credit_pence === 0 && e.debit_pence === 0 && e.credit_pence === 0);
  const credit = rows.filter(e => e.account_type === "asset" && e.adjustment_credit_pence === charge && e.adjustment_debit_pence === 0);
  if (charge <= 0 || rows.length !== 2 || debit.length !== 1 || credit.length !== 1) throw new Error("Depreciation draft no longer agrees to the asset schedule. Reconcile the adjustments before review.");
}
