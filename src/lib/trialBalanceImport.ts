import type { TBEntry } from "@/components/accounts/TrialBalanceStep";
import { validateTrialBalance } from "./accountsDraftMath";
import { validAccountingDate } from "./bookkeepingHandoff";
import { parsePence } from "./quickEntry";

export const TB_CSV_HEADER = "client_id,period_start,period_end,account_code,account_name,account_type,debit_gbp,credit_gbp";
export const MAX_TB_BYTES = 1024 * 1024;
export const MAX_TB_ROWS = 1000;
const accountTypes = ["asset","liability","equity","income","expense"];
export type ImportScope = {clientId:string;start:string;end:string};
export type ImportMode = "current" | "comparative";
export type ImportedBalance = {scope:ImportScope;entries:TBEntry[];debitPence:number;creditPence:number};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function checkScope(scope:ImportScope) {
  if (!uuid.test(scope.clientId) || !validAccountingDate(scope.start) || !validAccountingDate(scope.end) || scope.start > scope.end) throw new Error("Confirm the source client and accounting period.");
}

/** Strict line-oriented CSV; quoted commas and escaped double quotes supported.
 * Embedded newlines, unclosed quotes and stray quotes are rejected. */
function parseLine(line:string):string[]{
  const fields:string[]=[];
  let value="", state:"start"|"plain"|"quoted"|"closed"="start";
  const finish=()=>{fields.push(value.trim());value="";state="start";};
  for(let i=0;i<line.length;i++){
    const ch=line[i];
    if(state==="quoted"){
      if(ch==='"'){if(line[i+1]==='"'){value+='"';i++;}else state="closed";}
      else value+=ch;
    }else if(ch===","){finish();}
    else if(state==="closed"){if(ch!==" "&&ch!=="\t")throw new Error("Unexpected text after closing quote.");}
    else if(ch==='"'){if(state!=="start")throw new Error("Unexpected quote in CSV field.");state="quoted";}
    else{value+=ch;state="plain";}
  }
  if(state==="quoted")throw new Error("Unclosed quoted field; embedded newlines are unsupported.");
  finish();
  return fields;
}

function amounts(entries:readonly TBEntry[],comparative=false){
  let dr=0n,cr=0n;
  for(const row of entries){
    const debit=comparative?row.comparative_debit_pence:row.debit_pence;
    const credit=comparative?row.comparative_credit_pence:row.credit_pence;
    if(!Number.isSafeInteger(debit)||!Number.isSafeInteger(credit)||debit<0||credit<0)throw new Error("Invalid whole-pence balance.");
    dr+=BigInt(debit);cr+=BigInt(credit);
  }
  const debitPence=Number(dr),creditPence=Number(cr);
  if(!Number.isSafeInteger(debitPence)||!Number.isSafeInteger(creditPence))throw new Error("Trial balance totals exceed the supported range.");
  return {debitPence,creditPence};
}

export function parseTrialBalanceCsv(csv:string,scope:ImportScope):ImportedBalance{
  checkScope(scope);
  if(csv.length>MAX_TB_BYTES)throw new Error("CSV exceeds the supported size.");
  const lines=csv.replace(/^\uFEFF/,"").split(/\r\n|\n|\r/);
  while(lines.length&&!lines[lines.length-1].trim())lines.pop();
  if(lines.length<2||lines.length>MAX_TB_ROWS+1)throw new Error("Include one header and 1–1,000 account rows.");
  if(parseLine(lines[0]).join(",")!==TB_CSV_HEADER)throw new Error("Use the exact template header. Amounts must be decimal GBP, not integer pence.");
  const seen=new Set<string>();
  const entries=lines.slice(1).map((line,index):TBEntry=>{
    try{
      const fields=parseLine(line);
      if(fields.length!==8)throw new Error("Expected eight columns.");
      const [client,start,end,code,name,type,debit,credit]=fields;
      if(client!==scope.clientId||start!==scope.start||end!==scope.end)throw new Error("Client or source period does not match.");
      if(!code||code.length>80||!name||name.length>240||!accountTypes.includes(type))throw new Error("Account code, name and valid classification are required.");
      if(seen.has(code.toLowerCase()))throw new Error("Duplicate account code.");
      seen.add(code.toLowerCase());
      const debit_pence=parsePence(debit),credit_pence=parsePence(credit);
      if(debit_pence>0&&credit_pence>0)throw new Error("Use the net balance: only one side may be positive.");
      return {account_code:code,account_name:name,account_type:type,debit_pence,credit_pence,adjustment_debit_pence:0,adjustment_credit_pence:0,adjustment_notes:"",sort_order:(index+1)*10,comparative_debit_pence:0,comparative_credit_pence:0};
    }catch(e){throw new Error("Row "+(index+2)+": "+(e instanceof Error?e.message:"Invalid source row."));}
  });
  validateTrialBalance(entries);
  return {scope,entries,...amounts(entries)};
}

export function applyTrialBalanceImport(existing:readonly TBEntry[],source:ImportedBalance,target:ImportScope,mode:ImportMode,confirmed:boolean):TBEntry[]{
  checkScope(target);checkScope(source.scope);
  if(!confirmed||source.scope.clientId!==target.clientId)throw new Error("Confirm the source evidence and matching client.");
  validateTrialBalance(source.entries);
  const totals=amounts(source.entries);
  if(totals.debitPence!==totals.creditPence||totals.debitPence!==source.debitPence||totals.creditPence!==source.creditPence)throw new Error("Source trial balance does not reconcile.");
  if(mode==="current"){
    if(existing.length)throw new Error("Current-year imports are only allowed into an empty draft.");
    if(source.scope.start!==target.start||source.scope.end!==target.end)throw new Error("Source period must match the current period.");
    return source.entries.map((row,i)=>({account_code:row.account_code,account_name:row.account_name,account_type:row.account_type,debit_pence:row.debit_pence,credit_pence:row.credit_pence,adjustment_debit_pence:0,adjustment_credit_pence:0,adjustment_notes:"",sort_order:(i+1)*10,comparative_debit_pence:0,comparative_credit_pence:0}));
  }
  if(mode!=="comparative"||source.scope.end>=target.start)throw new Error("Comparatives must end before the current accounting period.");
  if(existing.length)validateTrialBalance(existing);
  if(existing.some(row=>row.comparative_debit_pence!==0||row.comparative_credit_pence!==0))throw new Error("Comparative balances already exist. Reconcile those figures before importing another source.");
  const byCode=new Map(source.entries.map(row=>[row.account_code,row]));
  const next=existing.map(row=>{
    const prior=byCode.get(row.account_code);
    if(!prior)return {...row};
    if(prior.account_type!==row.account_type)throw new Error("Account classification differs for "+row.account_code+". Confirm the mapping.");
    byCode.delete(row.account_code);
    return {...row,comparative_debit_pence:prior.debit_pence,comparative_credit_pence:prior.credit_pence};
  });
  for(const prior of byCode.values())next.push({account_code:prior.account_code,account_name:prior.account_name,account_type:prior.account_type,debit_pence:0,credit_pence:0,adjustment_debit_pence:0,adjustment_credit_pence:0,adjustment_notes:"",sort_order:(next.length+1)*10,comparative_debit_pence:prior.debit_pence,comparative_credit_pence:prior.credit_pence});
  validateTrialBalance(next);
  if(new Set(next.map(row=>row.account_code.toLowerCase())).size!==next.length)throw new Error("Conflicting account codes; confirm the exact mapping before importing.");
  const comparison=amounts(next,true);
  if(comparison.debitPence!==totals.debitPence||comparison.creditPence!==totals.creditPence)throw new Error("Comparative mapping did not preserve the source totals.");
  return next;
}

/** Confirmed closing TB preview only: P&L is closed to an explicitly chosen
 * equity account. No current-year balance or ledger is modified. */
export function openingBalancePreview(source:ImportedBalance,equityCode:string){
  validateTrialBalance(source.entries);
  const totals=amounts(source.entries);
  if(totals.debitPence!==totals.creditPence)throw new Error("Reconcile the prior closing trial balance.");
  const equity=source.entries.filter(row=>row.account_code===equityCode&&row.account_type==="equity");
  if(equity.length!==1)throw new Error("Choose the confirmed profit/loss closing equity account.");
  const profit=source.entries.filter(row=>row.account_type==="income"||row.account_type==="expense").reduce((sum,row)=>sum+BigInt(row.credit_pence)-BigInt(row.debit_pence),0n);
  const rows=source.entries.filter(row=>["asset","liability","equity"].includes(row.account_type)).map(row=>{
    const net=BigInt(row.debit_pence)-BigInt(row.credit_pence)-(row.account_code===equityCode?profit:0n);
    const value=Number(net);
    if(!Number.isSafeInteger(value))throw new Error("Opening balance exceeds supported range.");
    return {code:row.account_code,name:row.account_name,type:row.account_type,debitPence:Math.max(0,value),creditPence:Math.max(0,-value)};
  });
  const debit=rows.reduce((n,row)=>n+BigInt(row.debitPence),0n),credit=rows.reduce((n,row)=>n+BigInt(row.creditPence),0n);
  if(debit!==credit||!Number.isSafeInteger(Number(debit))||!Number.isSafeInteger(Number(profit)))throw new Error("Opening balances could not be reconciled.");
  return {rows,profitPence:Number(profit),debitPence:Number(debit),creditPence:Number(credit)};
}
