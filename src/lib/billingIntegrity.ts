import { parsePence } from "./quickEntry";
import { validAccountingDate } from "./bookkeepingHandoff";

export type BillingLineInput={description:string;quantity:string;unit_price:string;vat_rate:string};
export function calculateBillingLine(line:BillingLineInput){
  const description=line.description.trim();
  if(!description||description.length>500)throw new Error("Enter a valid service description");
  const quantity=parsePence(line.quantity),price=parsePence(line.unit_price),rate=parsePence(line.vat_rate);
  if(quantity<=0||quantity>1000000||price<=0||rate>10000)throw new Error("Enter a positive quantity and price and VAT from 0 to 100%");
  const product=quantity*price;
  if(!Number.isSafeInteger(product)||product>10000000000000)throw new Error("Line total is outside supported range");
  const net=Math.floor((product+50)/100);
  if(!Number.isSafeInteger(net)||net<=0||net>100000000000)throw new Error("Line total is outside supported range");
  const vat=Math.floor((net*rate+5000)/10000);
  return {description,quantity:quantity/100,unit_price:price/100,vat_rate:rate/100,line_total:net/100,netPence:net,vatPence:vat};
}
export function calculateBillingDraft(lines:readonly BillingLineInput[]){
  if(!lines.length||lines.length>100)throw new Error("Enter 1–100 complete invoice lines");
  const items=lines.map(calculateBillingLine);
  const netPence=items.reduce((sum,l)=>sum+l.netPence,0),vatPence=items.reduce((sum,l)=>sum+l.vatPence,0);
  if(netPence+vatPence>100000000000)throw new Error("Invoice total is outside supported range");
  return {items,subtotal:netPence/100,vatAmount:vatPence/100,total:(netPence+vatPence)/100};
}
export function validateBillingDates(issue:string,due:string){
  if(!validAccountingDate(issue)||(due&&(!validAccountingDate(due)||due<issue)))throw new Error("Enter a valid issue date and a due date on or after issue");
}
type InvoiceBalance={status:string;total:number;amount_paid:number;due_date:string|null};
function storedPence(value:number){
  const p=Math.round(value*100);
  if(typeof value!=="number"||!Number.isSafeInteger(p)||p<0||Math.abs(value*100-p)>0.0001)throw new Error("Invalid recorded invoice amount");
  return p;
}
export function billingBalance(row:InvoiceBalance,today:string){
  const total=storedPence(row.total),paid=storedPence(row.amount_paid);
  if(paid>total||!["draft","sent","overdue","paid","cancelled"].includes(row.status)||(row.status==="paid"&&paid!==total)||(["draft","cancelled"].includes(row.status)&&paid!==0))throw new Error("Inconsistent recorded payment status");
  const open=["sent","overdue"].includes(row.status)?total-paid:0;
  return {outstanding:open,received:["sent","overdue","paid"].includes(row.status)?paid:0,overdue:open>0&&!!row.due_date&&validAccountingDate(row.due_date)&&row.due_date<today?open:0};
}
export function billingSummary(rows:readonly InvoiceBalance[],today:string){
  const result=rows.reduce((s,r)=>{const x=billingBalance(r,today);return {outstanding:s.outstanding+x.outstanding,received:s.received+x.received,overdue:s.overdue+x.overdue};},{outstanding:0,received:0,overdue:0});
  if(!Object.values(result).every(Number.isSafeInteger))throw new Error("Billing totals exceed supported precision");
  return result;
}

/** Prepare a template only; activating a recurring schedule is a separate release gate. */
export function buildRecurringTemplate(input:{tenantId:string;clientId:string;description:string;amount:string;vatRate:string;frequency:string;startDate:string}){
  if(!input.tenantId||!input.clientId)throw new Error("Choose an authorised practice and client");
  if(!["monthly","quarterly","annually"].includes(input.frequency))throw new Error("Choose a supported frequency");
  if(!validAccountingDate(input.startDate))throw new Error("Enter a valid first issue date");
  const line=calculateBillingLine({description:input.description,quantity:"1",unit_price:input.amount,vat_rate:input.vatRate});
  return {tenant_id:input.tenantId,client_id:input.clientId,description:line.description,frequency:input.frequency,net_amount_pence:line.netPence,vat_rate:line.vat_rate,total_pence:line.netPence+line.vatPence,next_issue_date:input.startDate,is_active:false};
}
