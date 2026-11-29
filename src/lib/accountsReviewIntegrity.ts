import { validAccountingDate } from "./bookkeepingHandoff";
import { isDocumentedConfirmation, requiredConfirmationKeys } from "./accountsConfirmations";

export type ReviewScope={tenantId:string;clientId:string;periodId:string;start:string;end:string};
export type ReviewTransaction={id:string;transaction_date:string;amount_pence:number};
export type ReviewDocument={id:string;status:string};
export type ReviewMatch={bank_transaction_id:string;document_id:string;status:string};
export function isEditableReviewStatus(status:string|null|undefined){
  return status==="drafting"||status==="reopened";
}
export function requireReviewScope(scope:ReviewScope,period:{id:string;tenant_id:string;client_id:string;period_start:string;period_end:string;status:string},control:{status:string}|null){
  if(period.id!==scope.periodId||period.tenant_id!==scope.tenantId||period.client_id!==scope.clientId||period.period_start!==scope.start||period.period_end!==scope.end||!validAccountingDate(scope.start)||!validAccountingDate(scope.end)||scope.start>scope.end)throw new Error("The accounting period changed. Reopen the current workspace.");
  if(!["draft","in_progress"].includes(period.status)||!control||!isEditableReviewStatus(control.status))throw new Error("Save the accounting compliance controls and use the controlled review/reopen workflow before changing this period.");
}
export function reviewNote(value:string){
  const note=value.trim();
  if(note.length<12||note.length>1000)throw new Error("Record the evidence and decision in 12–1,000 characters.");
  return note;
}
export function evidenceReviewMetrics(transactions:readonly ReviewTransaction[],documents:readonly ReviewDocument[],matches:readonly ReviewMatch[],scope:Pick<ReviewScope,"start"|"end">){
  const txIds=new Set(transactions.filter(t=>validAccountingDate(t.transaction_date)&&t.transaction_date>=scope.start&&t.transaction_date<=scope.end&&Number.isSafeInteger(t.amount_pence)).map(t=>t.id));
  const docIds=new Set(documents.filter(d=>["pending","processed"].includes(d.status)).map(d=>d.id));
  const confirmed=matches.filter(m=>m.status==="confirmed"&&txIds.has(m.bank_transaction_id)&&docIds.has(m.document_id));
  const covered=new Set(confirmed.map(m=>m.bank_transaction_id));
  return {totalTransactions:txIds.size,coveredTransactions:covered.size,unexplainedTransactions:txIds.size-covered.size,coverage:txIds.size?Math.round(covered.size/txIds.size*100):null,confirmedDocuments:new Set(confirmed.map(m=>m.document_id)).size,unresolvedLinks:matches.filter(m=>!txIds.has(m.bank_transaction_id)||!docIds.has(m.document_id)).length};
}
export function exactConfirmationCoverage(checks:readonly {check_key:string;status:string;notes:string|null}[]){
  const keys=new Set(checks.map(check=>check.check_key));
  const missing=requiredConfirmationKeys.filter(key=>!keys.has(key));
  const documented=checks.filter(isDocumentedConfirmation).length;
  return {missing,documented,total:checks.length,ready:missing.length===0&&keys.size===checks.length&&documented===checks.length};
}
