import {describe,it,expect} from "vitest";
import {buildTimeEntry,elapsedSeconds,timerMinutes,recentTimeWindow} from "@/lib/timeRecording";
const entry={description:"Bookkeeping",date:"2026-12-02",minutes:"45",clientId:"client",billable:true,rate:"125.75"};
describe("scoped time draft preparation",()=>{
  it("preserves decimal fee rates and draft-only status",()=>{
    expect(buildTimeEntry(entry,"2026-12-02")).toEqual({description:"Bookkeeping",date:"2026-12-02",duration_minutes:45,client_id:"client",is_billable:true,rate_pence:12575,status:"draft"});
  });
  it("allows unrated billable time and removes fee rate for internal work",()=>{
    expect(buildTimeEntry({...entry,rate:""},"2026-12-02").rate_pence).toBeNull();
    expect(buildTimeEntry({...entry,clientId:"",billable:false},"2026-12-02")).toMatchObject({client_id:null,rate_pence:null,is_billable:false});
  });
  it("rejects invalid dates, clientless billable work and nonintegral or excessive duration",()=>{
    for(const changes of [{date:"2026-12-03"},{date:"2026-02-30"},{clientId:""},{minutes:"1.5"},{minutes:"0"},{minutes:"1441"},{minutes:"1e2"},{rate:"1.001"},{description:" "}])expect(()=>buildTimeEntry({...entry,...changes},"2026-12-02")).toThrow();
  });
  it("uses elapsed monotonic time and validates whole-minute rounding",()=>{
    expect(elapsedSeconds(1000,126999)).toBe(125);
    expect(timerMinutes(125)).toBe(2);
    expect(timerMinutes(1)).toBe(1);
    expect(()=>timerMinutes(86401)).toThrow();
    expect(()=>elapsedSeconds(1000,999)).toThrow();
  });
  it("uses seven inclusive calendar dates across month and year boundaries",()=>{
    expect(recentTimeWindow("2027-01-02")).toEqual({from:"2026-12-27",to:"2027-01-02"});
  });
});
