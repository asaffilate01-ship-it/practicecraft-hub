import {validateEvidenceBatch} from "./clientEvidence";
const starts=(bytes:Uint8Array,signature:number[])=>signature.every((v,i)=>bytes[i]===v);
const ascii=(bytes:Uint8Array,offset:number,text:string)=>Array.from(text).every((c,i)=>bytes[offset+i]===c.charCodeAt(0));
export function evidenceHeaderMatches(name:string,bytes:Uint8Array){
  const ext=name.split(".").pop()?.toLowerCase();
  switch(ext){
    case "pdf":return ascii(bytes,0,"%PDF-");
    case "jpg":case "jpeg":return starts(bytes,[255,216,255]);
    case "png":return starts(bytes,[137,80,78,71,13,10,26,10]);
    case "webp":return ascii(bytes,0,"RIFF")&&ascii(bytes,8,"WEBP");
    case "doc":case "xls":return starts(bytes,[208,207,17,224,161,177,26,225]);
    case "docx":case "xlsx":return starts(bytes,[80,75,3,4]);
    case "csv":return bytes.length>0&&!starts(bytes,[255,254])&&!starts(bytes,[254,255])&&!bytes.includes(0);
    default:return false;
  }
}
/** Local format hints and exact within-batch bytes only, not malware or server-side verification. */
export async function preflightEvidence(files:readonly File[]){
  const batch=validateEvidenceBatch(files);
  const seen=new Set<string>();
  for(const file of files){
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(!evidenceHeaderMatches(file.name,bytes.slice(0,4096)))throw new Error("File content does not match a supported format: "+file.name);
    const digest=await crypto.subtle.digest("SHA-256",bytes);
    const hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
    if(seen.has(hash))throw new Error("The same file content appears more than once in this batch. Remove the duplicate.");
    seen.add(hash);
  }
  return batch;
}
type DocumentReference={id:string;storage_path:string;filename:string;size_bytes:number;mime_type:string;request_id:string|null;document_type:string;folder_path:string|null};
export function matchesUploadRecord(expected:DocumentReference,record:DocumentReference|null|undefined){
  return !!record&&expected.id===record.id&&expected.storage_path===record.storage_path&&expected.filename===record.filename&&expected.size_bytes===record.size_bytes&&expected.mime_type===record.mime_type&&expected.request_id===record.request_id&&expected.document_type===record.document_type&&expected.folder_path===record.folder_path;
}
export type UploadReference=DocumentReference;
