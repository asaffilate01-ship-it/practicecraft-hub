import { describe, expect, it } from "vitest";
import { comparePayrollEvidence, parsePayrollEvidence, payrollEvidenceHeader, validPayrollAmount } from "@/lib/payrollEvidence";

const run={id:"00000000-0000-4000-8000-000000000001",pay_date:"2026-10-31"};
const a="00000000-0000-4000-8000-000000000002",b="00000000-0000-4000-8000-000000000003",other="00000000-0000-4000-8000-000000000004";
const roster=new Set([a,b]);
const line=(id=a,amounts="300000,40000,16000,40000,10000,15000,1000,233000",idRun=run.id,date=run.pay_date)=>[idRun,date,id,amounts].join(",");
const parse=(...lines:string[])=>parsePayrollEvidence([payrollEvidenceHeader,...lines].join("\r\n"),run,roster);

describe("Payroll evidence reconciliation",()=>{
  it("parses exact run-bound pence amounts, including negative PAYE refunds",()=>{
    const result=parse(line(a,"300000,-4000,16000,40000,10000,15000,1000,277000"));
    expect(result[0]).toMatchObject({employee_id:a,gross_pence:300000,tax_pence:-4000,net_pence:277000});
  });
  it("rejects mismatched payment dates, different runs, unknown employees and repeated IDs",()=>{
    for(const lines of [[line(a,undefined,other)],[line(a,undefined,run.id,"2026-10-30")],[line(other)],[line(a),line(a)]])expect(()=>parse(...lines)).toThrow();
  });
  it("rejects partial or malformed sources without accepting partial figures",()=>{
    for(const amount of ["300000,1,2","300000,0.1,0,0,0,0,0,0","300000,=1+1,0,0,0,0,0,0","-300000,0,0,0,0,0,0,0","300000,,0,0,0,0,0,0"])expect(()=>parse(line(a,amount))).toThrow();
    expect(()=>parse()).toThrow();
    expect(()=>parsePayrollEvidence("employee,amount\nhello,5",run,roster)).toThrow();
  });
  it("matches all recorded fields independently of row order",()=>{
    const source=parse(line(a),line(b));
    expect(comparePayrollEvidence(source,[source[1],source[0]],roster)).toMatchObject({agrees:true,matched:2,differences:[],totals:{gross_pence:600000,net_pence:466000}});
  });
  it("detects equal-total but employee-level differences",()=>{
    const source=parse(line(a),line(b));
    const stored=[{...source[0],tax_pence:source[0].tax_pence+1},{...source[1],tax_pence:source[1].tax_pence-1}];
    expect(comparePayrollEvidence(source,stored,roster)).toMatchObject({agrees:false,matched:0,differences:[{employeeId:a,kind:"different_amount",field:"tax_pence",expected:40000,recorded:40001},{employeeId:b,kind:"different_amount",field:"tax_pence",expected:40000,recorded:39999}]});
  });
  it("flags missing evidence, unrecorded payroll and duplicate stored employees",()=>{
    const source=parse(line(a));
    const stored=parse(line(b));
    expect(comparePayrollEvidence(source,stored,roster).differences).toEqual(expect.arrayContaining([{employeeId:a,kind:"missing_stored"},{employeeId:b,kind:"missing_evidence"}]));
    expect(comparePayrollEvidence(source,[source[0],source[0]],roster).differences).toEqual([{employeeId:a,kind:"duplicate_stored"}]);
    expect(comparePayrollEvidence(source,[],roster).agrees).toBe(false);
  });
  it("never coerces missing stored amounts to zero",()=>{
    const source=parse(line(a,"0,0,0,0,0,0,0,0"));
    expect(comparePayrollEvidence(source,[{...source[0],tax_pence:null}],roster).differences[0]).toMatchObject({kind:"invalid_stored",field:"tax_pence",expected:0});
    expect(validPayrollAmount("net_pence",-1)).toBe(false);
    expect(validPayrollAmount("tax_pence",-1)).toBe(true);
    expect(validPayrollAmount("gross_pence","0")).toBe(false);
  });
});
