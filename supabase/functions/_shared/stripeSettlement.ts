type Invoice = {id:string;tenant_id:string;total:number;amount_paid:number;status:string;stripe_session_id:string|null;stripe_payment_intent_id?:string|null};
type Session = {id:string;mode:string|null;currency:string|null;amount_total:number|null;client_reference_id:string|null;metadata:Record<string,string>|null;payment_status:string;status:string|null;payment_intent:string|{id:string}|null};
const money=(value:number)=>{
  const p=Math.round(value*100);
  if(typeof value!=="number"||!Number.isSafeInteger(p)||p<0||Math.abs(value*100-p)>0.0001)throw new Error("Invalid invoice amount");
  return p;
};
export function payableInvoicePence(invoice:Invoice){
  if(!["sent","overdue","partially_paid"].includes(invoice.status))throw new Error("Invoice is not payable");
  const outstanding=money(invoice.total)-money(invoice.amount_paid);
  if(outstanding<50||outstanding>99999999)throw new Error("Invoice has no supported payable balance");
  return outstanding;
}
export function assertBoundCheckout(invoice:Invoice,session:Session,amountPence:number){
  if(!invoice.stripe_session_id||session.id!==invoice.stripe_session_id||session.mode!=="payment"||session.currency!=="gbp"||session.client_reference_id!==invoice.id||session.metadata?.invoice_id!==invoice.id||session.metadata?.tenant_id!==invoice.tenant_id||session.metadata?.amount_pence!==String(amountPence)||session.amount_total!==amountPence)throw new Error("Checkout session binding or amount mismatch");
}
export function validateSettlement(invoice:Invoice,session:Session){
  if(session.payment_status!=="paid"||session.status!=="complete")throw new Error("Checkout payment not complete");
  const intent=typeof session.payment_intent==="string"?session.payment_intent:session.payment_intent?.id;
  if(!intent||!/^pi_[A-Za-z0-9_]+$/.test(intent))throw new Error("Payment intent unavailable");
  if(invoice.status==="paid"){
    const previouslyRecorded=Number(session.metadata?.amount_pence);
    if(!Number.isSafeInteger(previouslyRecorded)||previouslyRecorded<50||previouslyRecorded>money(invoice.total)||money(invoice.amount_paid)!==money(invoice.total)||invoice.stripe_payment_intent_id!==intent)throw new Error("Paid invoice does not match recorded settlement");
    assertBoundCheckout(invoice,session,previouslyRecorded);
    return {alreadySettled:true,paymentIntentId:intent};
  }
  assertBoundCheckout(invoice,session,payableInvoicePence(invoice));
  return {alreadySettled:false,paymentIntentId:intent};
}
export function trustedStripeCheckoutUrl(url:unknown):string|null{
  if(typeof url!=="string")return null;
  try{const parsed=new URL(url);return parsed.protocol==="https:"&&parsed.hostname==="checkout.stripe.com"&&!parsed.username&&!parsed.password&&!parsed.port?parsed.toString():null;}catch{return null;}
}
