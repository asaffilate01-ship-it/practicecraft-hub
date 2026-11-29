import {useSearchParams} from "react-router-dom";
import {useClientContext} from "@/contexts/ClientContext";
import {TaskWorkspace} from "@/components/tasks/TaskWorkspace";
export default function Tasks(){
  const [params]=useSearchParams();
  const {selectedClientId}=useClientContext();
  return <TaskWorkspace clientId={selectedClientId||params.get("client")||null} taskId={params.get("task")}/>;
}
