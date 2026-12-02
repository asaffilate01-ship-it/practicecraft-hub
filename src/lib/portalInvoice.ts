import { validAccountingDate } from "./bookkeepingHandoff";
import { calculateBillingDraft } from "./billingIntegrity";
export const PORTAL_INVOICE_STATUSES=["sent","overdue","partially_paid","paid"] as const;
type Header={id:string;status:string;issue_date:string;due_date:string|null;total:number;amount_paid:number};
type FullHeader=Header&{subtotal:number;vat_amount:number};
type Line={id:string;invoice_id:string;description:string;quantity:number;unit_price:number;vat_rate:number;line_total:number};
const pence=(value:number)=>{
  const p=Math.round(value*100);
  if(typeof value!=="number"||!Number.isSafeInteger(p)||p<0||Math.abs(value*100-p)>0.0001)throw new Error("Invalid invoice amount");
  return p;
};
export function portalInvoiceBalance(invoice:Header){
  if(!PORTAL_INVOICE_STATUSES.some(s=>s===invoice.status)||!validAccountingDate(invoice.issue_date)||(invoice.due_date!==null&&(!validAccountingDate(invoice.due_date)||invoice.due_date<invoice.issue_date)))throw new Error("Invoice unavailable");
  const total=pence(invoice.total),paid=pence(invoice.amount_paid);
  if(paid>total||(invoice.status==="paid"&&paid!==total))throw new Error("Invalid payment record");
  const outstanding=total-paid;
  return {total,paid,outstanding,canPay:invoice.status!=="paid"&&outstanding>=50&&outstanding<=99999999};
}
export function inspectPortalInvoice(invoice:FullHeader,lines:readonly Line[]){
  const balance=portalInvoiceBalance(invoice);
  if(new Set(lines.map(l=>l.id)).size!==lines.length||lines.some(l=>l.invoice_id!==invoice.id))throw new Error("Invoice lines unavailable");
  const draft=calculateBillingDraft(lines.map(l=>({description:l.description,quantity:String(l.quantity),unit_price:String(l.unit_price),vat_rate:String(l.vat_rate)})));
  if(pence(invoice.subtotal)!==pence(draft.subtotal)||pence(invoice.vat_amount)!==pence(draft.vatAmount)||balance.total!==pence(draft.total)||lines.some((l,i)=>pence(l.line_total)!==draft.items[i].netPence))throw new Error("Invoice totals do not reconcile");
  return {...balance,net:pence(invoice.subtotal),vat:pence(invoice.vat_amount)};
}
export function portalInvoiceDate(value:string|null){
  if(!value||!validAccountingDate(value))return "Not recorded";
  return new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}).format(new Date(value+"T00:00:00Z"));
}
