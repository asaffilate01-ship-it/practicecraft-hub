import { validAccountingDate } from "./bookkeepingHandoff";
import { inspectQuickEntryLines } from "./quickEntry";

type Line={debit:number;credit:number;chart_of_accounts:{code:string;account_type:string}|null};
export function invoicePaymentTarget(invoice:{is_posted:boolean;reference:string|null;entry_date:string},lines:readonly Line[]){
  const sales=invoice.reference?.startsWith("SI-")===true;
  const purchase=invoice.reference?.startsWith("PI-")===true;
  if(!invoice.is_posted||(!sales&&!purchase)||!validAccountingDate(invoice.entry_date))throw new Error("A posted purchase or sales invoice is required");
  if(inspectQuickEntryLines(lines).status!=="balanced"||lines.some(line=>!line.chart_of_accounts))throw new Error("Complete balanced invoice lines are required");
  const controls=lines.filter(line=>line.chart_of_accounts?.code===(sales?"1100":"2000"));
  if(controls.length!==1)throw new Error("One debtor or creditor control line is required");
  const control=controls[0];
  if(control.chart_of_accounts?.account_type!==(sales?"asset":"liability")||(sales?(control.credit!==0||control.debit<=0):(control.debit!==0||control.credit<=0)))throw new Error("Invoice control line is not supported");
  const amount=Math.round((sales?control.debit:control.credit)*100);
  if(!Number.isSafeInteger(amount)||amount<=0)throw new Error("Invoice amount unavailable");
  const end=new Date(invoice.entry_date+"T00:00:00Z");
  end.setUTCDate(end.getUTCDate()+90);
  return {amountPence:sales?amount:-amount,from:invoice.entry_date,to:end.toISOString().slice(0,10)};
}
