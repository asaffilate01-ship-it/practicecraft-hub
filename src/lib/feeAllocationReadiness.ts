import {validAccountingDate} from "./bookkeepingHandoff";
import {timeReport} from "./practiceReporting";

export type FeeTimeRecord={id:string;client_id:string|null;task_id:string|null;date:string;duration_minutes:number;is_billable:boolean;rate_pence:number|null;status:string};
export type FeeTaskEvidence={id:string;client_id:string|null};
export type FeeReadinessReason="approval_required"|"status_not_supported"|"client_missing"|"rate_missing"|"task_not_linked"|"task_unavailable"|"task_client_mismatch"|"invalid_date_or_duration";
export function assessFeeTime(entry:FeeTimeRecord,tasks:ReadonlyMap<string,FeeTaskEvidence>){
  if(!entry.is_billable)return {kind:"nonbillable" as const,reasons:[] as FeeReadinessReason[],valuePence:null};
  const reasons:FeeReadinessReason[]=[];
  if(entry.status==="draft")reasons.push("approval_required");
  else if(entry.status!=="approved")reasons.push("status_not_supported");
  if(!entry.client_id)reasons.push("client_missing");
  if(!entry.task_id)reasons.push("task_not_linked");
  else {
    const task=tasks.get(entry.task_id);
    if(!task)reasons.push("task_unavailable");
    else if(task.client_id!==entry.client_id)reasons.push("task_client_mismatch");
  }
  if(entry.rate_pence===null)reasons.push("rate_missing");
  let valuePence:number|null=null;
  try{
    if(!validAccountingDate(entry.date))throw new Error("Date invalid");
    const summary=timeReport([entry]);
    if(entry.rate_pence!==null)valuePence=summary.recordedValuePence;
  }catch{reasons.push("invalid_date_or_duration");}
  return {kind:reasons.length?"review" as const:"candidate" as const,reasons,valuePence};
}
export function feeAllocationReadiness(entries:readonly FeeTimeRecord[],tasks:readonly FeeTaskEvidence[]){
  const taskMap=new Map(tasks.map(t=>[t.id,t]));
  const seen=new Set<string>();
  const rows=entries.map(entry=>{
    if(seen.has(entry.id))throw new Error("Duplicate time entry records");
    seen.add(entry.id);
    return {entry,...assessFeeTime(entry,taskMap)};
  });
  return {rows,reviewCount:rows.filter(r=>r.kind==="review").length,candidateCount:rows.filter(r=>r.kind==="candidate").length,nonbillableCount:rows.filter(r=>r.kind==="nonbillable").length};
}
