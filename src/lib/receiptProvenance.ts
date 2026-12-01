const object=(value:unknown):Record<string,unknown>|null=>value!==null&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:null;
const sha=(value:unknown):value is string=>typeof value==="string"&&/^[a-f0-9]{64}$/i.test(value);
export function inspectReceiptProvenance(raw:unknown, fingerprint:unknown){
  const p=object(raw);
  if(!p||p.provider!=="openai"||p.schema!=="taxlounge_receipt_v1"||p.advisory_only!==true||typeof p.model!=="string"||!/^gpt-[a-zA-Z0-9._-]{1,100}$/.test(p.model)||typeof p.extracted_at!=="string"||!Number.isFinite(Date.parse(p.extracted_at))||!sha(p.source_sha256))return {status:"unavailable" as const};
  const status=!sha(fingerprint)?"fingerprint_unavailable":p.source_sha256.toLowerCase()===fingerprint.toLowerCase()?"recorded_match":"recorded_mismatch";
  return {status,provider:"OpenAI",model:p.model,extractedAt:p.extracted_at,sourceHash:p.source_sha256};
}
type ReceiptIdentity={document_id:string;client_id:string|null;supplier_name:string|null;invoice_number:string|null;receipt_date:string|null;currency:string|null;total_gross_pence:number|null};
const normalize=(s:string|null)=>s?.trim().toLocaleLowerCase("en-GB").replace(/\s+/g," ")??"";
export function sameReceiptCandidate(source:ReceiptIdentity,candidate:ReceiptIdentity){
  if(!source.client_id||source.client_id!==candidate.client_id||source.document_id===candidate.document_id||source.currency!=="GBP"||candidate.currency!=="GBP"||!source.receipt_date||source.receipt_date!==candidate.receipt_date||!Number.isSafeInteger(source.total_gross_pence)||source.total_gross_pence!<=0||source.total_gross_pence!==candidate.total_gross_pence)return null;
  const supplier=normalize(source.supplier_name);
  if(!supplier||supplier!==normalize(candidate.supplier_name))return null;
  return normalize(source.invoice_number)&&normalize(source.invoice_number)===normalize(candidate.invoice_number)?"supplier_invoice_date_amount":"supplier_date_amount";
}
