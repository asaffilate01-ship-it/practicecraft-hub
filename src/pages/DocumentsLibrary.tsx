import {useSearchParams} from "react-router-dom";
import {useClientContext} from "@/contexts/ClientContext";
import {EvidenceLibraryWorkspace} from "@/components/documents/EvidenceLibraryWorkspace";
export default function DocumentsLibrary(){
  const {selectedClientId}=useClientContext();
  const [params]=useSearchParams();
  return <EvidenceLibraryWorkspace clientId={selectedClientId||params.get("client")||null}/>;
}
