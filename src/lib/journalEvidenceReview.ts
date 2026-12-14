import { inspectQuickEntryLines } from "./quickEntry";
import { validAccountingDate } from "./bookkeepingHandoff";

export const JOURNAL_REVIEW_LIMIT = 100;
export type JournalScope = { tenantId: string; clientId: string; journalId: string };
type Header = { id:string; tenant_id:string; client_id:string|null; entry_date:string; reference:string|null; is_posted:boolean };
type Line = { id:string; journal_entry_id:string; account_id:string; debit:number; credit:number; chart_of_accounts:{id:string;tenant_id:string;code:string;name:string}|null };
export type JournalEvidence = {status:"unavailable";reason:string} | {
  status:"balanced"|"incomplete"|"invalid"; recordedPosted:boolean; date:string; reference:string|null;
  lineCount:number; debitPence:number|null; creditPence:number|null;
};
const unavailable=(reason:string):JournalEvidence=>({status:"unavailable",reason});
export function inspectJournalEvidence(scope:JournalScope,header:Header|null,lines:readonly Line[]|null,count:number|null):JournalEvidence {
  if(!scope.tenantId||!scope.clientId||!scope.journalId||!header||header.id!==scope.journalId||header.tenant_id!==scope.tenantId||header.client_id!==scope.clientId||typeof header.is_posted!=="boolean"||!validAccountingDate(header.entry_date)) return unavailable("Journal identity or accounting date could not be verified.");
  if(!lines||count===null||!Number.isSafeInteger(count)||count<0||count!==lines.length||count>JOURNAL_REVIEW_LIMIT) return unavailable("Complete visible journal lines could not be retrieved. No balance conclusion is available.");
  const ids=new Set<string>();
  for(const line of lines){
    if(!line||!line.id||ids.has(line.id)||line.journal_entry_id!==scope.journalId||!line.chart_of_accounts||line.chart_of_accounts.id!==line.account_id||line.chart_of_accounts.tenant_id!==scope.tenantId) return unavailable("Line identity or account lineage could not be verified.");
    ids.add(line.id);
  }
  const inspected=inspectQuickEntryLines(lines);
  const status=inspected.status==="balanced"?"balanced":inspected.status==="incomplete"?"incomplete":"invalid";
  return {status,recordedPosted:header.is_posted,date:header.entry_date,reference:header.reference,lineCount:count,
    debitPence:status==="invalid"?null:inspected.debitPence,creditPence:status==="invalid"?null:inspected.creditPence};
}
