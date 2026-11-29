import {EvidenceLibraryWorkspace} from "@/components/documents/EvidenceLibraryWorkspace";
export function DocumentsTab({clientId}:{clientId:string}){
  return <EvidenceLibraryWorkspace clientId={clientId} compact/>;
}
