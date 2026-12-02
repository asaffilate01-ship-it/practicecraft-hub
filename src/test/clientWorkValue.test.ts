import {describe,it,expect} from "vitest";
import {clientWorkValue} from "@/lib/clientWorkValue";
const client={id:"a",legal_name:"Client A"};
const invoice={client_id:"a",subtotal:100,vat_amount:20,total:120,amount_paid:20,status:"sent",due_date:"2026-11-01"};
const time={client_id:"a",duration_minutes:30,is_billable:true,rate_pence:10001,status:"approved"};
describe("client fee and work value review",()=>{
  it("separates recorded fees from approved and draft time values",()=>{
    const rows=clientWorkValue([invoice],[time,{...time,status:"draft"},{...time,status:"billed",rate_pence:null}],[client],"2026-12-02");
    expect(rows[0]).toMatchObject({name:"Client A",fees:{issuedNetPence:10000,outstandingPence:10000},approved:{recordedValuePence:5001},draft:{recordedValuePence:5001},other:{unratedMinutes:30},all:{minutes:90,recordedValuePence:10002},entryCount:3});
  });
  it("separates clients and unassigned work even when names coincide",()=>{
    const rows=clientWorkValue([invoice],[time,{...time,client_id:"b"},{...time,client_id:null}], [client,{id:"b",legal_name:"Client A"}],"2026-12-02");
    expect(rows.map(r=>r.clientId)).toEqual(expect.arrayContaining(["a","b",null]));
    expect(rows.find(r=>r.clientId==="b")?.fees.issuedCount).toBe(0);
  });
  it("rejects missing client identity and invalid source records",()=>{
    expect(()=>clientWorkValue([invoice],[],[],"2026-12-02")).toThrow();
    expect(()=>clientWorkValue([invoice],[{...time,rate_pence:-1}],[client],"2026-12-02")).toThrow();
    expect(()=>clientWorkValue([{...invoice,total:119}],[],[client],"2026-12-02")).toThrow();
  });
  it("does not invent a value for unrated time and handles fee-only records",()=>{
    expect(clientWorkValue([],[{...time,rate_pence:null}],[client],"2026-12-02")[0].approved).toMatchObject({recordedValuePence:0,unratedMinutes:30});
    expect(clientWorkValue([invoice],[],[client],"2026-12-02")[0].all.minutes).toBe(0);
  });
});
