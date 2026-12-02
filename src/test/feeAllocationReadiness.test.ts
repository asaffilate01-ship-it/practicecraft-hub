import {describe,it,expect} from "vitest";
import {assessFeeTime,feeAllocationReadiness,type FeeTimeRecord} from "@/lib/feeAllocationReadiness";
const entry:FeeTimeRecord={id:"time-1",client_id:"client-1",task_id:"task-1",date:"2026-12-02",duration_minutes:30,is_billable:true,rate_pence:10001,status:"approved"};
const task={id:"task-1",client_id:"client-1"};
const tasks=new Map([[task.id,task]]);
describe("fee allocation evidence readiness",()=>{
  it("identifies an approved rated client-linked candidate without allocation",()=>{
    expect(assessFeeTime(entry,tasks)).toEqual({kind:"candidate",reasons:[],valuePence:5001});
  });
  it("flags draft, missing rate and missing task without inventing values",()=>{
    expect(assessFeeTime({...entry,status:"draft",rate_pence:null,task_id:null},tasks)).toEqual({kind:"review",reasons:["approval_required","task_not_linked","rate_missing"],valuePence:null});
  });
  it("rejects inaccessible or other-client task evidence",()=>{
    expect(assessFeeTime(entry,new Map()).reasons).toContain("task_unavailable");
    expect(assessFeeTime(entry,new Map([[task.id,{...task,client_id:"other"}]])).reasons).toContain("task_client_mismatch");
  });
  it("distinguishes non-billable and other recorded states",()=>{
    expect(assessFeeTime({...entry,is_billable:false},tasks).kind).toBe("nonbillable");
    expect(assessFeeTime({...entry,status:"billed"},tasks).reasons).toContain("status_not_supported");
  });
  it("flags invalid data and refuses duplicate time identifiers",()=>{
    expect(assessFeeTime({...entry,rate_pence:-1},tasks).valuePence).toBeNull();
    expect(assessFeeTime({...entry,date:"2026-02-30"},tasks).reasons).toContain("invalid_date_or_duration");
    expect(()=>feeAllocationReadiness([entry,entry],[task])).toThrow("Duplicate time entry records");
  });
  it("separates candidate, review and non-billable counts",()=>{
    expect(feeAllocationReadiness([entry,{...entry,id:"2",status:"draft"},{...entry,id:"3",is_billable:false}],[task])).toMatchObject({candidateCount:1,reviewCount:1,nonbillableCount:1});
  });
});
