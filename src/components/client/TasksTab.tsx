import {TaskWorkspace} from "@/components/tasks/TaskWorkspace";
export function TasksTab({clientId}:{clientId:string;clientName:string}){
  return <TaskWorkspace clientId={clientId} compact/>;
}
