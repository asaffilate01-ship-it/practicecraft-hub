import { validAccountingDate } from "./bookkeepingHandoff";

export const charityStructures = [
  ["cio", "Charitable incorporated organisation"],
  ["charitable_company", "Charitable company"],
  ["trust", "Charitable trust"],
  ["unincorporated_association", "Unincorporated association"],
  ["other", "Other — specialist review"],
] as const;
export function validateCharityStructure(value: string) {
  if (!charityStructures.some(([id]) => id === value)) throw new Error("Confirm the actual charity legal structure.");
  return value;
}
export function validateSpecialistPeriod(start: string, end: string) {
  if (!validAccountingDate(start) || !validAccountingDate(end) || start > end) throw new Error("Enter valid period dates in chronological order.");
}
export function validatePartnershipTaxYear(value: string) {
  if (!/^\d{4}-\d{2}$/.test(value)) throw new Error("Choose a tax year in YYYY-YY format.");
  const first = Number(value.slice(0,4));
  if (first < 1900 || value.slice(5) !== String(first + 1).slice(-2)) throw new Error("Tax year must contain consecutive years.");
  return value;
}

const MAX = 999999999999;
const safe = (n: number) => Number.isSafeInteger(n) && Math.abs(n) <= MAX;
const money = (n: number) => safe(n) && n >= 0;

export type FundMovement = {
  id: string; name: string; category: "unrestricted" | "restricted" | "endowment";
  opening: number; income: number; expenditure: number; transfers: number;
};
export function reconcileCharityFunds(rows: readonly FundMovement[]) {
  if (!rows.length || rows.length > 100) throw new Error("Enter between 1 and 100 fund records.");
  const ids = new Set<string>(), names = new Set<string>();
  const funds = rows.map(row => {
    const name = row.name.trim().toLowerCase();
    if (!row.id || ids.has(row.id) || !name || names.has(name)) throw new Error("Each fund needs a unique name and identity.");
    ids.add(row.id); names.add(name);
    if (!["unrestricted","restricted","endowment"].includes(row.category) || !safe(row.opening) || !money(row.income) || !money(row.expenditure) || !safe(row.transfers)) throw new Error("Check the fund categories and whole-pence amounts.");
    const closing = row.opening + row.income - row.expenditure + row.transfers;
    if (!safe(closing)) throw new Error("Closing fund balance exceeds the supported amount range.");
    return {...row, closing};
  });
  const total = (key: "opening"|"income"|"expenditure"|"transfers"|"closing") => {
    const sum = funds.reduce((n,row) => n + BigInt(row[key]), 0n);
    const value = Number(sum);
    if (!safe(value)) throw new Error("Fund totals exceed the supported amount range.");
    return value;
  };
  const totals = {opening:total("opening"),income:total("income"),expenditure:total("expenditure"),transfers:total("transfers"),closing:total("closing")};
  return {funds, totals, transfersBalance: totals.transfers === 0, negativeFunds: funds.filter(f=>f.closing<0).map(f=>f.id)};
}

export type PartnerAllocationSource = {id:string;display_name:string;joined_at:string|null;left_at:string|null;profit_share_percent:number|null;loss_share_percent:number|null};
function shareUnits(value:number|null) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 100) throw new Error("Every included partner needs a confirmed share.");
  const units = Math.round(value * 10000);
  if (Math.abs(value*10000-units)>0.000001) throw new Error("Shares must have at most four decimal places.");
  return units;
}
/** Only constant, full-period agreements. Changes during the period require a specialist split schedule.
 * Allocate rounding residuals by largest remainder, tie-broken by stable partner identity. */
export function allocatePartnershipResult(resultPence:number, partners:readonly PartnerAllocationSource[],start:string,end:string) {
  validateSpecialistPeriod(start,end);
  if (!safe(resultPence)) throw new Error("Enter an accountant-confirmed signed result in whole pence.");
  if (new Set(partners.map(p=>p.id)).size !== partners.length) throw new Error("Duplicate partner records.");
  const included = partners.filter(p=>{
    if (!p.id || !p.joined_at || !validAccountingDate(p.joined_at) || (p.left_at && (!validAccountingDate(p.left_at) || p.left_at < p.joined_at))) throw new Error("Confirm all partner join and leave dates.");
    if (p.joined_at > end || (p.left_at && p.left_at < start)) return false;
    if (p.joined_at > start || (p.left_at && p.left_at <= end)) throw new Error("Partner membership changed during the period. A split allocation workpaper is required.");
    return true;
  });
  if (included.length < 2) throw new Error("At least two full-period partners are required.");
  const shares = included.map(p=>({partner:p,units:shareUnits(resultPence < 0 ? p.loss_share_percent : p.profit_share_percent)}));
  if (shares.reduce((n,s)=>n+s.units,0)!==1000000) throw new Error("Applicable partner shares must total exactly 100%.");
  const magnitude = BigInt(Math.abs(resultPence)), denominator=1000000n;
  const allocation=shares.map(s=>{
    const numerator=magnitude*BigInt(s.units);
    return {...s,amount:numerator/denominator,remainder:numerator%denominator};
  });
  let remainder=magnitude-allocation.reduce((n,s)=>n+s.amount,0n);
  const order=[...allocation].sort((a,b)=>a.remainder===b.remainder?a.partner.id.localeCompare(b.partner.id):a.remainder>b.remainder?-1:1);
  for(const item of order){if(remainder===0n)break;item.amount++;remainder--;}
  return allocation.map(s=>({id:s.partner.id,name:s.partner.display_name,percent:s.units/10000,amountPence:s.amount===0n?0:Number(s.amount)*(resultPence<0?-1:1)}));
}
export function signedPence(value:string): number {
  const match=value.trim().match(/^(-?)(\d{1,10})(?:\.(\d{1,2}))?$/);
  if(!match)throw new Error("Enter pounds and up to two decimal places.");
  const amount=(Number(match[2])*100+Number((match[3]??"").padEnd(2,"0")))*(match[1]?-1:1);
  if(!safe(amount))throw new Error("Amount outside supported range.");
  return amount;
}
export const specialistMoney=(value:number|null|undefined)=>typeof value==="number"&&Number.isSafeInteger(value)?new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"}).format(value/100):"—";
