import type { BankCsvResult } from "./bankCsv";

export function inspectBankStatement(parsed:BankCsvResult) {
  const rows=parsed.transactions;
  if(parsed.errors.length||!rows.length||rows.length>10000)throw new Error(parsed.errors[0]||"Choose a statement with 1 to 10,000 valid rows");
  let credits=0,debits=0;
  for(const row of rows){
    if(!Number.isSafeInteger(row.amount_pence)||row.amount_pence===0)throw new Error("Invalid statement amount");
    if(row.amount_pence>0)credits+=row.amount_pence;
    else debits-=row.amount_pence;
  }
  if(!Number.isSafeInteger(credits)||!Number.isSafeInteger(debits))throw new Error("Statement totals exceed safe precision");
  const dates=rows.map(r=>r.transaction_date).sort();
  const allBalances=rows.length>1&&rows.every(r=>Number.isSafeInteger(r.running_balance_pence));
  let balanceStatus:"unavailable"|"consistent"|"inconsistent"="unavailable";
  if(allBalances){
    const ascending=rows.every((r,i)=>i===0||r.transaction_date>=rows[i-1].transaction_date);
    const descending=rows.every((r,i)=>i===0||r.transaction_date<=rows[i-1].transaction_date);
    const forwards=ascending&&rows.every((r,i)=>i===0||r.running_balance_pence===rows[i-1].running_balance_pence!+r.amount_pence);
    const backwards=descending&&rows.every((r,i)=>i===0||rows[i-1].running_balance_pence===r.running_balance_pence!+rows[i-1].amount_pence);
    balanceStatus=forwards||backwards?"consistent":"inconsistent";
  }
  return {count:rows.length,credits,debits,net:credits-debits,firstDate:dates[0],lastDate:dates[dates.length-1],balanceStatus};
}
