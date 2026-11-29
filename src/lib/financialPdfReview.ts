import { validateFinancialPdfExtract, PDF_SCHEMA, type FinancialPdfExtract } from "../../supabase/functions/_shared/financialPdf.ts";

export type PdfReviewSource={documentId:string;clientId:string;updatedAt:string};
export type PdfReviewResult={
  source:PdfReviewSource&{sha256:string};
  extraction:FinancialPdfExtract;
  provenance:{provider:"openai";model:string;responseId:string;approvalRef:string;schema:typeof PDF_SCHEMA;advisoryOnly:true};
};
export type RowDecision="matches"|"exclude";
const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==="object"&&!Array.isArray(value);
export function validatePdfPreview(value:unknown,expected:PdfReviewSource):PdfReviewResult{
  if(!record(value)||!record(value.source)||!record(value.provenance))throw new Error("Unconfirmed PDF response.");
  const {source,provenance}=value;
  if(source.documentId!==expected.documentId||source.clientId!==expected.clientId||source.updatedAt!==expected.updatedAt||
    typeof source.sha256!=="string"||!/^[a-f0-9]{64}$/.test(source.sha256)||
    provenance.provider!=="openai"||provenance.schema!==PDF_SCHEMA||provenance.advisoryOnly!==true||
    typeof provenance.model!=="string"||!provenance.model||provenance.model.length>100||
    typeof provenance.responseId!=="string"||!/^resp_[a-zA-Z0-9_-]{1,160}$/.test(provenance.responseId)||
    typeof provenance.approvalRef!=="string"||provenance.approvalRef.length<5||provenance.approvalRef.length>160)throw new Error("PDF source or provenance could not be confirmed.");
  return {source:{...expected,sha256:source.sha256},extraction:validateFinancialPdfExtract(value.extraction),provenance:{provider:"openai",model:provenance.model,responseId:provenance.responseId,approvalRef:provenance.approvalRef,schema:PDF_SCHEMA,advisoryOnly:true}};
}
function csvCell(value:string|number){
  // All source text is untrusted. Prevent spreadsheet formula execution even
  // in quoted cells, including leading whitespace and signed amounts.
  let text=String(value);
  if(/^[\s]*[=+\-@]/.test(text)||/^[\t\r\n]/.test(text))text="'"+text;
  return '"'+text.replaceAll('"','""')+'"';
}
export function buildPdfEvidenceCsv(result:PdfReviewResult,expected:PdfReviewSource,decisions:readonly (RowDecision|undefined)[],note:string){
  const checked=validatePdfPreview(result,expected);
  const rows=checked.extraction.rows;
  if(!rows.length||decisions.length!==rows.length||Array.from(decisions).some(d=>d!=="matches"&&d!=="exclude")||!decisions.includes("matches")||note.trim().length<12||note.length>1000)throw new Error("Review every extracted cell, retain at least one verified cell and document the evidence check.");
  const header=["document_id","client_id","source_updated_at","source_sha256","provider","model","response_id","schema","reported_kind","period_label","currency_label","unit_label","partial_reported","page","section","row_label","column_heading","printed_amount","review_decision","review_note","workpaper_status"];
  const data=rows.map((row,i)=>[expected.documentId,expected.clientId,expected.updatedAt,checked.source.sha256,checked.provenance.provider,checked.provenance.model,checked.provenance.responseId,checked.provenance.schema,checked.extraction.kind,checked.extraction.period_label??"",checked.extraction.currency_label??"",checked.extraction.unit_label??"",String(checked.extraction.partial),row.page,row.section,row.label,row.column,row.printed_amount,decisions[i]!,note.trim(),"evidence_only_not_trial_balance"]);
  return [header,...data].map(row=>row.map(csvCell).join(",")).join("\r\n")+"\r\n";
}
