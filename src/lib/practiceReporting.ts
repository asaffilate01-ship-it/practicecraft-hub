import {validAccountingDate} from "./bookkeepingHandoff";
type Invoice={subtotal:number;vat_amount:number;total:number;amount_paid:number;status:string;due_date:string|null};
type Time={duration_minutes:number;is_billable:boolean;rate_pence:number|null};
function pence(value:number){
  const p=Math.round(value*100);
  if(typeof value!=="number"||!Number.isSafeInteger(p)||p<0||Math.abs(value*100-p)>0.0001)throw new Error("Invalid recorded monetary amount");
  return p;
}
function sum(a:number,b:number){const n=a+b;if(!Number.isSafeInteger(n))throw new Error("Report exceeds safe precision");return n;}
export function reportDateRange(from:string,to:string){
  if(!validAccountingDate(from)||!validAccountingDate(to)||to<from)throw new Error("Choose a valid reporting range");
  const days=(Date.parse(to)-Date.parse(from))/86400000;
  if(days>366)throw new Error("Choose at most 367 calendar days");
  return {from,to};
}
export function invoiceReport(rows:readonly Invoice[],today:string){
  if(!validAccountingDate(today))throw new Error("Invalid report date");
  const result={issuedNetPence:0,issuedGrossPence:0,recordedPaidPence:0,outstandingPence:0,overduePence:0,unknownDuePence:0,issuedCount:0,age:[0,0,0,0]};
  for(const row of rows){
    if(["draft","cancelled","void"].includes(row.status)){if(pence(row.amount_paid)!==0)throw new Error("Excluded invoice has recorded receipts");continue;}
    if(!["sent","overdue","paid","partially_paid"].includes(row.status))throw new Error("Unsupported recorded status");
    const net=pence(row.subtotal),vat=pence(row.vat_amount),gross=pence(row.total),paid=pence(row.amount_paid);
    if(net+vat!==gross||paid>gross||(row.status==="paid"&&paid!==gross))throw new Error("Inconsistent invoice record");
    const balance=gross-paid;
    result.issuedCount++;
    result.issuedNetPence=sum(result.issuedNetPence,net);
    result.issuedGrossPence=sum(result.issuedGrossPence,gross);
    result.recordedPaidPence=sum(result.recordedPaidPence,paid);
    result.outstandingPence=sum(result.outstandingPence,balance);
    if(balance&&(!row.due_date||!validAccountingDate(row.due_date)))result.unknownDuePence=sum(result.unknownDuePence,balance);
    if(balance&&row.due_date&&validAccountingDate(row.due_date)&&row.due_date<today){
      const days=(Date.parse(today)-Date.parse(row.due_date))/86400000;
      const bucket=days<=30?0:days<=60?1:days<=90?2:3;
      result.age[bucket]=sum(result.age[bucket],balance);
      result.overduePence=sum(result.overduePence,balance);
    }
  }
  return result;
}
export function timeReport(rows:readonly Time[]){
  const result={minutes:0,billableMinutes:0,ratedMinutes:0,unratedMinutes:0,recordedValuePence:0};
  for(const row of rows){
    if(!Number.isSafeInteger(row.duration_minutes)||row.duration_minutes<=0)throw new Error("Invalid recorded duration");
    result.minutes=sum(result.minutes,row.duration_minutes);
    if(!row.is_billable)continue;
    result.billableMinutes=sum(result.billableMinutes,row.duration_minutes);
    if(row.rate_pence==null){result.unratedMinutes=sum(result.unratedMinutes,row.duration_minutes);continue;}
    if(!Number.isSafeInteger(row.rate_pence)||row.rate_pence<0)throw new Error("Invalid recorded hourly rate");
    const product=row.duration_minutes*row.rate_pence;
    if(!Number.isSafeInteger(product)||product>Number.MAX_SAFE_INTEGER-30)throw new Error("Time value exceeds safe precision");
    result.ratedMinutes=sum(result.ratedMinutes,row.duration_minutes);
    result.recordedValuePence=sum(result.recordedValuePence,Math.floor((product+30)/60));
  }
  return result;
}
