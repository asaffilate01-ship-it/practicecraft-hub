import { describe, expect, it } from "vitest";
import { calculateAsset, assetSchedule, applyDepreciationDraft, validateDepreciationDraft } from "@/lib/assetDepreciation";
import type { FixedAsset } from "@/components/accounts/FixedAssetScheduleStep";
import type { TBEntry } from "@/components/accounts/TrialBalanceStep";

const asset = (patch: Partial<FixedAsset> = {}): FixedAsset => ({
  id:"asset-a",description:"Equipment",category:"office_equipment",acquisitionDate:"2025-01-01",availableForUseDate:"2025-01-01",
  policyNote:"Daily apportionment confirmed against the register",costPence:100000,residualPence:10000,usefulLifeYears:5,
  depreciationMethod:"straight_line",rbRate:25,bfDepreciationPence:18000,disposalPence:0,disposalDate:"",...patch,
});
const calc = (patch: Partial<FixedAsset> = {}) => calculateAsset(asset(patch),"2026-01-01","2026-12-31");
const row = (code: string, type: string, patch: Partial<TBEntry> = {}): TBEntry => ({
  account_code:code, account_name:code,account_type:type,debit_pence:0,credit_pence:0,adjustment_debit_pence:0,adjustment_credit_pence:0,adjustment_notes:"",
  comparative_debit_pence:0,comparative_credit_pence:0,sort_order:10,...patch
});
describe("Fixed asset accounting workpapers", () => {
  it("calculates full-year straight-line and reducing-balance charges separately", () => {
    expect(calc()).toMatchObject({openingCost:100000,openingDepreciation:18000,charge:18000,closingDepreciation:36000,closingNBV:64000});
    expect(calc({depreciationMethod:"reducing_balance"}).charge).toBe(20500);
  });
  it("starts depreciation at the confirmed available-for-use date and supports leap-year periods", () => {
    const result=calculateAsset(asset({acquisitionDate:"2024-01-01",availableForUseDate:"2024-07-01",bfDepreciationPence:0}),"2024-01-01","2024-12-31");
    expect(result.additions).toBe(100000);
    expect(result.charge).toBe(Math.round(18000*184/366));
    expect(calc({acquisitionDate:"2026-01-01",availableForUseDate:"2027-01-01",bfDepreciationPence:0}).charge).toBe(0);
  });
  it("caps depreciation at residual value and permits documented non-depreciation", () => {
    expect(calc({bfDepreciationPence:85000})).toMatchObject({charge:5000,closingNBV:10000});
    expect(calc({depreciationMethod:"none"}).charge).toBe(0);
  });
  it("removes disposed cost and accumulated depreciation, even when proceeds are zero", () => {
    const result=calc({disposalDate:"2026-07-01",disposalPence:0});
    const expected=Math.round(18000*181/365);
    expect(result).toMatchObject({charge:expected,disposalCost:100000,disposalDepreciation:18000+expected,closingCost:0,closingDepreciation:0,closingNBV:0,disposalGain:-(82000-expected)});
    expect(calc({disposalDate:"2026-07-01",disposalPence:90000}).disposalGain).toBe(90000-(82000-expected));
  });
  it("blocks legacy AIA, missing policy, invalid amounts and incomplete dates", () => {
    for(const patch of [{depreciationMethod:"aia" as const},{policyNote:""},{costPence:-1},{residualPence:100001},{availableForUseDate:""},{disposalPence:1000},{disposalDate:"2026-02-30"},{bfDepreciationPence:90001}]) expect(()=>calc(patch)).toThrow();
    expect(assetSchedule([asset(),asset({id:"asset-b",policyNote:""})],"2026-01-01","2026-12-31")).toMatchObject({valid:false,totals:null});
  });
  it("creates a balanced workpaper adjustment only once and blocks changed schedules", () => {
    const entries=[row("6900","expense"),row("1401","asset",{credit_pence:18000})];
    const result=applyDepreciationDraft(entries,18000,"6900","1401");
    expect(result[0].adjustment_debit_pence).toBe(18000);
    expect(result[1].adjustment_credit_pence).toBe(18000);
    expect(entries[0].adjustment_debit_pence).toBe(0);
    expect(()=>validateDepreciationDraft(result,18000)).not.toThrow();
    expect(()=>validateDepreciationDraft(result,20000)).toThrow();
    expect(()=>applyDepreciationDraft(result,18000,"6900","1401")).toThrow();
    expect(()=>applyDepreciationDraft([row("6900","expense",{debit_pence:100}),entries[1]],18000,"6900","1401")).toThrow();
  });
});
