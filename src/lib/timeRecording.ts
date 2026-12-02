import {parsePence} from "./quickEntry";
import {validAccountingDate} from "./bookkeepingHandoff";

export function buildTimeEntry(input:{description:string;date:string;minutes:string;clientId:string;billable:boolean;rate:string},today:string){
  const description=input.description.trim();
  if(!description||description.length>1000)throw new Error("Enter a work description (1–1000 characters)");
  if(!validAccountingDate(input.date)||!validAccountingDate(today)||input.date>today)throw new Error("Choose a valid date no later than today");
  if(!/^\d{1,4}$/.test(input.minutes.trim()))throw new Error("Enter whole minutes");
  const minutes=Number(input.minutes);
  if(minutes<1||minutes>1440)throw new Error("Duration must be 1–1440 minutes");
  if(input.billable&&!input.clientId)throw new Error("Select a client for billable time");
  const rate=input.billable&&input.rate.trim()?parsePence(input.rate):null;
  if(rate!==null&&rate>10000000)throw new Error("Hourly rate exceeds supported range");
  return {description,date:input.date,duration_minutes:minutes,client_id:input.clientId||null,is_billable:input.billable,rate_pence:rate,status:"draft"};
}
export function elapsedSeconds(start:number,now:number){
  if(!Number.isFinite(start)||!Number.isFinite(now)||now<start)throw new Error("Timer clock is invalid");
  return Math.floor((now-start)/1000);
}
export function timerMinutes(seconds:number){
  if(!Number.isSafeInteger(seconds)||seconds<0||seconds>86400)throw new Error("Timer exceeds one day; split the entry");
  return Math.max(1,Math.round(seconds/60));
}
export function recentTimeWindow(today:string){
  if(!validAccountingDate(today))throw new Error("Invalid reporting date");
  const from=new Date(today+"T00:00:00Z");
  from.setUTCDate(from.getUTCDate()-6);
  return {from:from.toISOString().slice(0,10),to:today};
}
