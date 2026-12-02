import {assessFeeTime,type FeeTimeRecord,type FeeTaskEvidence} from "./feeAllocationReadiness";
import {calculateBillingDraft} from "./billingIntegrity";
import {validAccountingDate} from "./bookkeepingHandoff";
import {parsePence} from "./quickEntry";

type Invoice={id:string;client_id:string|null;issue_date:string;status:string;subtotal:number;vat_amount:number;total:number;amount_paid:number};
type Line={id:string;invoice_id:string;description:string;quantity:number;unit_price:number;vat_rate:number;line_total:number};
const pence=(value:number)=>{
  const p=Math.round(value*100);
  if(typeof value!=="number"||!Number.isSafeInteger(p)||p<0||Math.abs(value*100-p)>0.0001)throw new Error("Invalid recorded amount");
  return p;
};
export function feeInvoiceWindow(entryDate:string){
  if(!validAccountingDate(entryDate))throw new Error("Invalid recorded time date");
  const to=new Date(entryDate+"T00:00:00Z");to.setUTCDate(to.getUTCDate()+90);
  return {from:entryDate,to:to.toISOString().slice(0,10)};
}
export function inspectFeeInvoice(entry:FeeTimeRecord,task:FeeTaskEvidence,invoice:Invoice,lines:readonly Line[]){
  const evidence=assessFeeTime(entry,new Map([[task.id,task]]));
  if(evidence.kind!=="candidate"||evidence.valuePence===null||evidence.valuePence<=0)throw new Error("Approved, rated time and matching task evidence required");
  const window=feeInvoiceWindow(entry.date);
  if(!entry.client_id||entry.client_id!==invoice.client_id||!["sent","overdue","paid","partially_paid"].includes(invoice.status)||!validAccountingDate(invoice.issue_date)||invoice.issue_date<window.from||invoice.issue_date>window.to)throw new Error("Invoice outside the supported client, issue window or status");
  if(new Set(lines.map(l=>l.id)).size!==lines.length||lines.some(l=>l.invoice_id!==invoice.id))throw new Error("Invoice line identity mismatch");
  const calculated=calculateBillingDraft(lines.map(l=>({description:l.description,quantity:String(l.quantity),unit_price:String(l.unit_price),vat_rate:String(l.vat_rate)})));
  if(pence(invoice.subtotal)!==pence(calculated.subtotal)||pence(invoice.vat_amount)!==pence(calculated.vatAmount)||pence(invoice.total)!==pence(calculated.total)||pence(invoice.amount_paid)>pence(invoice.total)||(invoice.status==="paid"&&pence(invoice.amount_paid)!==pence(invoice.total))||lines.some((l,i)=>pence(l.line_total)!==calculated.items[i].netPence))throw new Error("Recorded invoice totals do not reconcile");
  return {timeValuePence:evidence.valuePence,lines:lines.map((l,i)=>({id:l.id,description:l.description,netPence:calculated.items[i].netPence}))};
}
/** Upper-bound comparison only: existing allocations are not known. */
export function previewFeeAmount(timeValuePence:number,lineNetPence:number,amount:string){
  const requested=parsePence(amount);
  if(!Number.isSafeInteger(timeValuePence)||!Number.isSafeInteger(lineNetPence)||requested<=0||requested>Math.min(timeValuePence,lineNetPence))throw new Error("Enter a positive amount no greater than the recorded time value and line net amount");
  return requested;
}
