import { evidenceCategories, evidenceFilename, type EvidenceCategory } from "./clientEvidence";
import { linkedEvidenceCategory, safeClientDocumentPath } from "./documentRequestFlow";

export type LibraryScope = {tenantId:string;clientId:string|null};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const libraryCategory = (value:unknown) => evidenceCategories.find(item=>item.id===value);
export function staffEvidencePath(scope:LibraryScope,category:EvidenceCategory,id:string,name:string) {
  if(!uuid.test(scope.tenantId)||(scope.clientId!==null&&!uuid.test(scope.clientId))||!uuid.test(id)||!libraryCategory(category))throw new Error("Invalid evidence storage scope.");
  return scope.tenantId+"/"+(scope.clientId??"general")+"/staff/"+category+"/"+id+"_"+evidenceFilename(name);
}
export function canReadLibraryPath(doc:{tenant_id:string;client_id:string|null;storage_path:string},scope:LibraryScope,allClients=false){
  return doc.tenant_id===scope.tenantId&&(allClients||doc.client_id===scope.clientId)&&safeClientDocumentPath(doc.storage_path,doc.tenant_id,doc.client_id??"general");
}
export function libraryCategoryId(doc:{folder_path:string|null;document_type:string}){
  return linkedEvidenceCategory(doc);
}
export function normaliseEvidenceTags(value:string){
  const tags=[...new Set(value.split(",").map(tag=>tag.trim()).filter(Boolean))];
  if(tags.length>12||tags.some(tag=>tag.length>40))throw new Error("Use up to 12 tags, each at most 40 characters.");
  return tags;
}
export async function fileSha256(file:Pick<File,"arrayBuffer">){
  const digest=await crypto.subtle.digest("SHA-256",await file.arrayBuffer());
  return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");
}
export type EvidenceOutcome={name:string;status:"received"|"duplicate"|"check"|"not attempted";detail?:string};
export function batchHasUncertainSave(outcomes:readonly EvidenceOutcome[]){
  return outcomes.some(row=>row.status==="check");
}
