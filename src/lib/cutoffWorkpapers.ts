import { z } from "zod";
import type { TBEntry } from "@/components/accounts/TrialBalanceStep";
import { validateTrialBalance } from "./accountsDraftMath";
import { validAccountingDate } from "./bookkeepingHandoff";

export const cutoffKinds = ["expense_accrual","accrued_income","prepayment","deferred_income"] as const;
export type CutoffKind = typeof cutoffKinds[number];
export const cutoffLabels: Record<CutoffKind,string> = {
  expense_accrual:"Accrued expense",accrued_income:"Accrued income",prepayment:"Prepaid expense",deferred_income:"Deferred income",
};
export const cutoffAccountTypes: Record<CutoffKind,readonly [string,string]> = {
  expense_accrual:["expense","liability"],accrued_income:["asset","income"],prepayment:["asset","expense"],deferred_income:["income","liability"],
};
export type CutoffScope = {periodId:string;start:string;end:string};
const prefix = "[Cut-off workpaper v1] ";
const MAX_PENCE=99999999999;
const isAmount=(value:number)=>Number.isSafeInteger(value)&&value>0&&value<=MAX_PENCE;
const day=86400000;
const apportion=(kind:CutoffKind)=>kind==="prepayment"||kind==="deferred_income";
export type CutoffInput = {
  id:string;kind:CutoffKind;reference:string;reason:string;sourcePence:number;
  coverageStart:string;coverageEnd:string;debitCode:string;creditCode:string;confirmed:boolean;
};
export type CutoffWorkpaper = Omit<CutoffInput,"confirmed"> & CutoffScope & {amountPence:number};
const workpaperSchema=z.object({
  id:z.string().uuid(),kind:z.enum(cutoffKinds),reference:z.string().trim().min(1).max(160),reason:z.string().trim().min(12).max(600),
  sourcePence:z.number(),coverageStart:z.string(),coverageEnd:z.string(),debitCode:z.string().min(1).max(80),creditCode:z.string().min(1).max(80),
  periodId:z.string().min(1),start:z.string(),end:z.string(),amountPence:z.number(),
}).strict();

function checkScope(scope:CutoffScope) {
  if(!scope.periodId||!validAccountingDate(scope.start)||!validAccountingDate(scope.end)||scope.start>scope.end)throw new Error("An authorised accounting period is required.");
}

/** Straight-line daily allocation only for amounts wholly recognised in the
 * current period and covering service dates within and beyond that period.
 * All source amounts are accountant-confirmed book amounts, not VAT or tax. */
export function cutoffAmount(kind:CutoffKind,sourcePence:number,coverageStart:string,coverageEnd:string,scope:CutoffScope) {
  checkScope(scope);
  if(!cutoffKinds.includes(kind)||!isAmount(sourcePence))throw new Error("Enter a positive whole-pence amount within the supported range.");
  if(!apportion(kind)){
    if(coverageStart||coverageEnd)throw new Error("Accruals use a confirmed unrecorded amount, not a daily allocation.");
    return sourcePence;
  }
  if(!validAccountingDate(coverageStart)||!validAccountingDate(coverageEnd)||coverageStart<scope.start||coverageStart>scope.end||coverageEnd<=scope.end)throw new Error("Coverage must begin within the period and extend beyond its end.");
  const totalDays=(Date.parse(coverageEnd)-Date.parse(coverageStart))/day+1;
  const futureDays=(Date.parse(coverageEnd)-Date.parse(scope.end))/day;
  if(!Number.isSafeInteger(totalDays)||totalDays>3660||futureDays<=0||futureDays>=totalDays)throw new Error("Unsupported service coverage dates.");
  const numerator=BigInt(sourcePence)*BigInt(futureDays),denominator=BigInt(totalDays);
  const amount=Number((2n*numerator+denominator)/(2n*denominator));
  if(!isAmount(amount))throw new Error("The apportioned adjustment rounds to zero.");
  return amount;
}
export function isCutoffRow(entry:Pick<TBEntry,"adjustment_notes">) {
  return entry.adjustment_notes?.startsWith(prefix)===true;
}
function parseNote(note:string):CutoffWorkpaper {
  try{return workpaperSchema.parse(JSON.parse(note.slice(prefix.length))) as CutoffWorkpaper;}
  catch{throw new Error("A cut-off workpaper note is malformed. Reconcile the original record before saving.");}
}
function uniqueAccount(entries:readonly TBEntry[],code:string,type:string){
  const rows=entries.filter(e=>e.account_code===code);
  if(rows.length!==1||rows[0].account_type!==type)throw new Error("Choose a unique existing "+type+" account for "+code+".");
  return rows[0];
}
function checkSource(entries:readonly TBEntry[],record:CutoffWorkpaper){
  if(!apportion(record.kind))return;
  const source=record.kind==="prepayment"?uniqueAccount(entries,record.creditCode,"expense"):uniqueAccount(entries,record.debitCode,"income");
  const balance=record.kind==="prepayment"?source.debit_pence-source.credit_pence:source.credit_pence-source.debit_pence;
  if(!Number.isSafeInteger(balance)||balance<record.sourcePence)throw new Error("The recorded expense or income does not support the confirmed source amount. Reconcile the base trial balance.");
}
export function readCutoffWorkpapers(entries:readonly TBEntry[],scope:CutoffScope,verifySource=true):CutoffWorkpaper[] {
  checkScope(scope);
  const groups=new Map<string,{record:CutoffWorkpaper;rows:TBEntry[];note:string}>();
  for(const row of entries.filter(isCutoffRow)){
    const note=row.adjustment_notes,record=parseNote(note);
    const group=groups.get(record.id);
    if(group){if(group.note!==note)throw new Error("Paired cut-off workpaper evidence differs.");group.rows.push(row);}
    else groups.set(record.id,{record,rows:[row],note});
  }
  const references=new Set<string>();
  for(const {record,rows} of groups.values()){
    if(record.periodId!==scope.periodId||record.start!==scope.start||record.end!==scope.end)throw new Error("Cut-off workpaper belongs to another accounting period.");
    if(record.amountPence!==cutoffAmount(record.kind,record.sourcePence,record.coverageStart,record.coverageEnd,scope))throw new Error("Cut-off amount differs from its confirmed workpaper.");
    const ref=record.reference.trim().toLowerCase();
    if(references.has(ref))throw new Error("Repeated source evidence reference.");references.add(ref);
    const [drType,crType]=cutoffAccountTypes[record.kind];
    const dr=uniqueAccount(entries,record.debitCode,drType),cr=uniqueAccount(entries,record.creditCode,crType);
    if(dr===cr||rows.length!==2||!rows.includes(dr)||!rows.includes(cr)||dr.adjustment_debit_pence!==record.amountPence||dr.adjustment_credit_pence!==0||cr.adjustment_credit_pence!==record.amountPence||cr.adjustment_debit_pence!==0)throw new Error("Cut-off workpaper entries no longer agree to the confirmed balanced pair.");
    if(verifySource)checkSource(entries,record);
  }
  return [...groups.values()].map(g=>g.record);
}
export function applyCutoffDraft(entries:readonly TBEntry[],input:CutoffInput,scope:CutoffScope):TBEntry[] {
  validateTrialBalance(entries);
  const existing=readCutoffWorkpapers(entries,scope);
  if(input.confirmed!==true)throw new Error("Confirm source evidence, classification and absence of a duplicate adjustment.");
  const amountPence=cutoffAmount(input.kind,input.sourcePence,input.coverageStart,input.coverageEnd,scope);
  const {confirmed,...details}=input;
  const record=workpaperSchema.parse({...details,reference:input.reference.trim(),reason:input.reason.trim(),...scope,amountPence}) as CutoffWorkpaper;
  if(existing.some(e=>e.id===record.id||e.reference.toLowerCase()===record.reference.toLowerCase()))throw new Error("This evidence reference already has a cut-off draft.");
  const [drType,crType]=cutoffAccountTypes[record.kind];
  const dr=uniqueAccount(entries,record.debitCode,drType),cr=uniqueAccount(entries,record.creditCode,crType);
  if(dr===cr||[dr,cr].some(row=>row.adjustment_debit_pence!==0||row.adjustment_credit_pence!==0||row.adjustment_notes?.trim()))throw new Error("Selected accounts already contain adjustment amounts or notes. Reconcile them manually; nothing was changed.");
  checkSource(entries,record);
  const note=prefix+JSON.stringify(record);
  return entries.map(row=>row===dr?{...row,adjustment_debit_pence:amountPence,adjustment_notes:note}:row===cr?{...row,adjustment_credit_pence:amountPence,adjustment_notes:note}:{...row});
}
export function removeCutoffDraft(entries:readonly TBEntry[],id:string,scope:CutoffScope):TBEntry[]{
  const record=readCutoffWorkpapers(entries,scope,false).find(row=>row.id===id);
  if(!record)throw new Error("Intact cut-off workpaper not found.");
  return entries.map(row=>isCutoffRow(row)&&parseNote(row.adjustment_notes).id===id?{...row,adjustment_debit_pence:0,adjustment_credit_pence:0,adjustment_notes:""}:{...row});
}
