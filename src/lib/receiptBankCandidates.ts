import { validAccountingDate } from "./bookkeepingHandoff";
import type { ReceiptDraft } from "./receiptReview";

/** Search target only, never a determination of payment or VAT treatment. */
export function receiptPaymentTarget(receipt:ReceiptDraft) {
  const {receipt_date:date,currency,total_gross_pence:gross,total_net_pence:net,total_vat_pence:vat}=receipt;
  if(currency!=="GBP"||!date||!validAccountingDate(date)||!receipt.supplier_name?.trim())throw new Error("A dated GBP receipt with a supplier is required");
  if(gross==null||net==null||vat==null||![gross,net,vat].every(Number.isSafeInteger)||gross<=0||net<=0||vat<0||gross>100000000000||net+vat!==gross)throw new Error("Valid whole-pence receipt totals are required");
  const from=new Date(date+"T00:00:00Z"),to=new Date(date+"T00:00:00Z");
  from.setUTCDate(from.getUTCDate()-7);to.setUTCDate(to.getUTCDate()+7);
  return {amountPence:-gross,from:from.toISOString().slice(0,10),to:to.toISOString().slice(0,10)};
}
