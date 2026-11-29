import {validAccountingDate} from "./bookkeepingHandoff";
import type {Tables,Enums} from "@/integrations/supabase/types";

export const TASK_STATES=["todo","in_progress","blocked","awaiting_client","awaiting_hmrc","done","cancelled"] as const;
export const TASK_PRIORITIES=["low","medium","high","urgent"] as const;
export const taskLabels:Record<Enums<"task_status">,string>={todo:"To do",in_progress:"In progress",blocked:"Blocked",awaiting_client:"Awaiting client",awaiting_hmrc:"Awaiting HMRC",done:"Done",cancelled:"Cancelled"};
export type TaskForm={title:string;description:string;priority:string;dueDate:string;clientId:string;status:string};
export type TaskFilter="all"|"open"|"overdue"|"mine"|"closed";
export function validateTaskForm(form:TaskForm){
  const title=form.title.trim(),description=form.description.trim();
  if(!title||title.length>160||description.length>3000)throw new Error("Enter a title up to 160 characters and description up to 3,000 characters.");
  if(form.dueDate&&!validAccountingDate(form.dueDate))throw new Error("Enter a valid due date.");
  if(!TASK_PRIORITIES.includes(form.priority as Enums<"priority">)||!TASK_STATES.includes(form.status as Enums<"task_status">))throw new Error("Choose a supported task priority and state.");
  return {title,description:description||null,priority:form.priority as Enums<"priority">,due_date:form.dueDate||null,status:form.status as Enums<"task_status">};
}
export function isTaskClosed(status:string){return status==="done"||status==="cancelled";}
export function filterTask(row:Pick<Tables<"tasks">,"title"|"description"|"status"|"due_date"|"assigned_to_user_id">,filter:TaskFilter,term:string,userId:string,today:string){
  if(filter==="open"&&isTaskClosed(row.status)||filter==="closed"&&!isTaskClosed(row.status)||filter==="mine"&&(isTaskClosed(row.status)||row.assigned_to_user_id!==userId)||filter==="overdue"&&(isTaskClosed(row.status)||!row.due_date||!validAccountingDate(row.due_date)||row.due_date>=today))return false;
  return (row.title+" "+(row.description??"")).toLowerCase().includes(term.trim().toLowerCase());
}
export function taskCompletionDate(next:Enums<"task_status">,previous?:Pick<Tables<"tasks">,"status"|"completed_at">,now=new Date()){
  return next==="done"?(previous?.status==="done"&&previous.completed_at?previous.completed_at:now.toISOString()):null;
}
