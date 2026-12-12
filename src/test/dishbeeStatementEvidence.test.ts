import { describe, expect, it } from "vitest";
import { inspectDishbeeStatement, statementHeader } from "@/lib/dishbeeStatementEvidence";
const id=(n:number)=>"c3000000-0000-4000-8000-"+String(n).padStart(12,"0");
const base=["recorded_calculation_not_payout",id(2),id(3),id(1),"2026-12-09T12:00:00.000Z","false",id(4),"2026-11-01","2026-11-30","GBP","10000","800","200","9000","9900","calculation_reconciles"];
const csv=(rows:readonly string[][])=>[statementHeader,...rows].map(row=>row.map(value=>'"'+value.replaceAll('"','""')+'"').join(",")).join("\r\n")+"\r\n";
const changed=(index:number,value:string)=>base.map((cell,i)=>i===index?value:cell);
describe("Dishbee statement review evidence",()=>{
  it("reads the existing all-quoted Dishbee export and preserves company scope",()=>{
    expect(inspectDishbeeStatement(csv([base]))).toMatchObject({ok:true,limited:false,companyReference:id(1),venueReference:id(3),tenantReference:id(2),periods:[{id:id(4),gross:10000,commission:800,refunds:200,net:9000,fee:9900,needsReview:false,overlaps:false}]});
  });
  it("retains unknown values and limited coverage rather than inventing amounts",()=>{
    const row=[...base];row[5]="true";row[10]="";row[13]="";row[15]="needs_review";
    expect(inspectDishbeeStatement(csv([row]))).toMatchObject({ok:true,limited:true,periods:[{gross:null,net:null,needsReview:true}]});
  });
  it("rejects payout labels, invalid dates, mixed currencies, wrong amounts and forged review status",()=>{
    for(const [index,value] of [[0,"payout"],[4,"2026-02-30T12:00:00.000Z"],[7,"2026-11-31"],[9,"USD"],[10,"1.1"],[11,"-1"],[13,"9001"],[15,"needs_review"]] as const) expect(inspectDishbeeStatement(csv([changed(index,value)]))).toMatchObject({ok:false});
  });
  it("rejects mixed company and snapshot or duplicate statement IDs",()=>{
    for(const index of [1,2,3,4,5]) {const second=changed(index,index===4?"2026-12-10T12:00:00.000Z":index===5?"true":id(9));second[6]=id(5);second[7]="2026-10-01";second[8]="2026-10-31";expect(inspectDishbeeStatement(csv([base,second]))).toMatchObject({ok:false});}
    expect(inspectDishbeeStatement(csv([base,base]))).toMatchObject({ok:false});
  });
  it("flags overlapping periods rather than summing them",()=>{
    const second=[...base];second[6]=id(5);second[7]="2026-11-15";second[8]="2026-12-01";
    expect(inspectDishbeeStatement(csv([base,second]))).toMatchObject({ok:true,periods:[{overlaps:true},{overlaps:true}]});
  });
  it("rejects unexpected columns, injection, malformed or oversized records",()=>{
    expect(inspectDishbeeStatement(csv([[...base,"person@example.test"]]))).toMatchObject({ok:false});
    expect(inspectDishbeeStatement(csv([changed(6,"=FORMULA()")]))).toMatchObject({ok:false});
    expect(inspectDishbeeStatement("not a report")).toMatchObject({ok:false});
    expect(inspectDishbeeStatement(" ".repeat(65537))).toMatchObject({ok:false});
    expect(inspectDishbeeStatement(csv(Array.from({length:13},()=>base)))).toMatchObject({ok:false});
  });
});
