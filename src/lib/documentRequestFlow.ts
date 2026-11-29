import { evidenceCategories, type EvidenceCategory } from "./clientEvidence";
import { validAccountingDate } from "./bookkeepingHandoff";

export const OPEN_REQUEST_STATUSES = ["pending","sent","partially_fulfilled"];
const canonicalIds = new Set<string>(evidenceCategories.map(category=>category.id));
const aliases:Record<string,EvidenceCategory> = {
  receipts:"receipt", invoices:"invoice", bank_statements:"bank_statement",
  accounts:"prior_accounts", previous_accounts:"prior_accounts",
  trial_balances:"trial_balance", p60:"payroll", tax_return:"tax", dividend_voucher:"tax",
  proof_of_address:"id_document", engagement_letter:"correspondence",
};

export function requestCategory(value:unknown):EvidenceCategory|null {
  if(typeof value!=="string")return null;
  const key=value.trim().toLowerCase().replace(/[\s-]+/g,"_");
  if(canonicalIds.has(key))return key as EvidenceCategory;
  return Object.prototype.hasOwnProperty.call(aliases,key)?aliases[key]:null;
}
export function requestCategoryLabel(value:string){
  const category=requestCategory(value);
  const label=evidenceCategories.find(item=>item.id===category)?.label;
  return label ? (value===category?label:value+" ("+label+")") : value+" (unmapped)";
}
export function isOpenRequest(status:string){return OPEN_REQUEST_STATUSES.includes(status);}
export function acceptsRequestCategory(types:readonly string[],category:EvidenceCategory){
  if(!Array.isArray(types)||!canonicalIds.has(category))return false;
  return types.length===0||types.some(type=>requestCategory(type)===category);
}

export function validateNewRequest(input:{title:string;description:string;dueDate:string;categories:readonly string[]}){
  const title=input.title.trim(),description=input.description.trim();
  if(!title||title.length>160||description.length>2000)throw new Error("Enter a title up to 160 characters and description up to 2,000 characters.");
  if(input.dueDate&&!validAccountingDate(input.dueDate))throw new Error("Choose a valid due date.");
  if(!input.categories.length||input.categories.some(category=>!canonicalIds.has(category))||new Set(input.categories).size!==input.categories.length)throw new Error("Select one or more distinct evidence categories.");
  return {title,description:description||null,due_date:input.dueDate||null,document_types:[...input.categories],status:"pending"};
}

type RequestScope={id:string;tenant_id:string;client_id:string;status:string;document_types:string[]};
export type LinkedEvidence={id:string;tenant_id:string;client_id:string|null;request_id:string|null;document_type:string;folder_path:string|null;status:string;filename:string;updated_at:string;storage_path:string};
export function linkedEvidenceCategory(doc:Pick<LinkedEvidence,"folder_path"|"document_type">):EvidenceCategory|null {
  if(doc.folder_path?.startsWith("/portal/")||doc.folder_path?.startsWith("/staff/")){
    const category=doc.folder_path.split("/")[2];
    const definition=doc.folder_path.split("/").length===3?evidenceCategories.find(item=>item.id===category):undefined;
    return definition&&definition.type===doc.document_type?definition.id:null;
  }
  return requestCategory(doc.document_type);
}
export function evidenceCoverage(request:RequestScope,documents:readonly LinkedEvidence[]){
  const linked=documents.filter(doc=>doc.tenant_id===request.tenant_id&&doc.client_id===request.client_id&&doc.request_id===request.id);
  const eligible=linked.filter(doc=>["pending","processed"].includes(doc.status)&&safeClientDocumentPath(doc.storage_path,request.tenant_id,request.client_id));
  const categories=new Set(eligible.map(linkedEvidenceCategory).filter(Boolean));
  const missing=request.document_types.filter(type=>{const category=requestCategory(type);return !category||!categories.has(category);});
  const duplicates=new Set(linked.map(doc=>doc.id)).size!==linked.length;
  return {linked,eligible,missing,canFulfil:isOpenRequest(request.status)&&eligible.length>0&&missing.length===0&&!duplicates&&linked.every(doc=>safeClientDocumentPath(doc.storage_path,request.tenant_id,request.client_id))};
}
export function evidenceFingerprint(request:RequestScope,documents:readonly LinkedEvidence[]){
  return JSON.stringify([request.id,request.status,request.document_types,evidenceCoverage(request,documents).linked.map(doc=>[doc.id,doc.updated_at,doc.status,doc.folder_path,doc.document_type,doc.storage_path]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))]);
}
export function safeClientDocumentPath(path:string,tenantId:string,clientId:string){
  const segments=path.split("/");
  return segments.length>=3&&segments[0]===tenantId&&segments[1]===clientId&&segments.every(segment=>!!segment&&segment!=="."&&segment!==".."&&!/[\\%\u0000-\u001f]/.test(segment));
}
