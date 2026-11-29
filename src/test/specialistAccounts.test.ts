import { describe, expect, it } from "vitest";
import { allocatePartnershipResult, reconcileCharityFunds, signedPence, validateCharityStructure, validatePartnershipTaxYear, validateSpecialistPeriod, type FundMovement, type PartnerAllocationSource } from "@/lib/specialistAccounts";
const fund=(id:string,category:FundMovement["category"],patch:Partial<FundMovement>={}):FundMovement=>({id,name:id,category,opening:10000,income:2000,expenditure:500,transfers:0,...patch});
const partner=(id:string,profit:number|null,loss:number|null,patch:Partial<PartnerAllocationSource>={}):PartnerAllocationSource=>({id,display_name:id,profit_share_percent:profit,loss_share_percent:loss,joined_at:"2020-01-01",left_at:null,...patch});
const start="2025-04-06",end="2026-04-05";
describe("Specialist accounts preparation",()=>{
  it("requires actual legal structure, valid dates and consecutive tax years",()=>{
    expect(validateCharityStructure("cio")).toBe("cio");
    expect(()=>validateCharityStructure("")).toThrow();
    expect(()=>validateSpecialistPeriod("2025-02-29","2025-03-31")).toThrow();
    expect(()=>validateSpecialistPeriod(end,start)).toThrow();
    expect(validatePartnershipTaxYear("2025-26")).toBe("2025-26");
    expect(()=>validatePartnershipTaxYear("2025-27")).toThrow();
  });
  it("parses signed pounds without rounding extra decimal places",()=>{
    expect(signedPence("-123.45")).toBe(-12345);
    expect(signedPence("0")).toBe(0);
    expect(signedPence("1.2")).toBe(120);
    for(const value of ["","1.005","1e4","12abc","10000000000"])expect(()=>signedPence(value)).toThrow();
  });
  it("reconciles named funds and balanced transfers without mixing fund restrictions",()=>{
    const result=reconcileCharityFunds([fund("General","unrestricted",{transfers:-2000}),fund("Project","restricted",{transfers:2000}),fund("Permanent","endowment",{opening:5000,income:0,expenditure:0})]);
    expect(result.funds.map(f=>f.closing)).toEqual([9500,13500,5000]);
    expect(result.totals).toEqual({opening:25000,income:4000,expenditure:1000,transfers:0,closing:28000});
    expect(result.transfersBalance).toBe(true);
    expect(result.negativeFunds).toEqual([]);
  });
  it("reports unmatched transfers and negative closing funds",()=>{
    const result=reconcileCharityFunds([fund("Restricted","restricted",{opening:0,income:0,expenditure:100,transfers:-10})]);
    expect(result.transfersBalance).toBe(false);
    expect(result.negativeFunds).toEqual(["Restricted"]);
    expect(result.totals.closing).toBe(-110);
  });
  it("rejects incomplete, repeated and invalid fund inputs",()=>{
    for(const rows of [[],[fund("A","restricted"),fund("B","endowment",{name:" a "})],[fund("A","unrestricted",{income:-1})],[fund("A","unrestricted",{opening:0.1})],[fund("","restricted")]])expect(()=>reconcileCharityFunds(rows)).toThrow();
  });
  it("allocates exact pennies using stable largest-remainder ordering",()=>{
    const partners=[partner("B",50,50),partner("A",50,50)];
    const allocation=allocatePartnershipResult(101,partners,start,end);
    expect(allocation.map(a=>a.amountPence)).toEqual([50,51]);
    expect(allocation.reduce((sum,a)=>sum+a.amountPence,0)).toBe(101);
    expect(allocatePartnershipResult(101,[...partners].reverse(),start,end).find(a=>a.id==="A")?.amountPence).toBe(51);
  });
  it("uses loss ratios separately, preserves the sign and reconciles zero shares",()=>{
    const partners=[partner("A",50,70),partner("B",50,30),partner("C",0,0)];
    expect(allocatePartnershipResult(-101,partners,start,end).map(a=>a.amountPence)).toEqual([-71,-30,0]);
    expect(allocatePartnershipResult(100,partners,start,end).map(a=>a.amountPence)).toEqual([50,50,0]);
  });
  it("requires applicable shares to total exactly 100% with at most four decimal places",()=>{
    for(const partners of [[partner("A",50,50),partner("B",49,50)],[partner("A",null,50),partner("B",100,50)],[partner("A",50.00001,50),partner("B",49.99999,50)],[partner("A",50,50),partner("A",50,50)]])expect(()=>allocatePartnershipResult(100,partners,start,end)).toThrow();
    expect(allocatePartnershipResult(100,[partner("A",33.3333,50),partner("B",66.6667,50)],start,end).map(a=>a.amountPence)).toEqual([33,67]);
  });
  it("rejects mid-period membership changes and unresolved dates, excluding out-of-period partners",()=>{
    const active=[partner("A",50,50),partner("B",50,50)];
    expect(allocatePartnershipResult(100,[...active,partner("C",10,10,{left_at:"2025-04-05"}),partner("D",10,10,{joined_at:"2026-04-06"})],start,end)).toHaveLength(2);
    for(const patch of [{joined_at:"2025-04-07"},{left_at:end},{joined_at:null},{left_at:"2019-01-01"}])expect(()=>allocatePartnershipResult(100,[...active,partner("C",0,0,patch)],start,end)).toThrow();
  });
});
