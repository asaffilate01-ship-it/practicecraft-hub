import { validAccountingDate } from "./bookkeepingHandoff";

export const payrollEvidenceFields = [
  "gross_pence","tax_pence","ni_employee_pence","ni_employer_pence",
  "pension_employee_pence","pension_employer_pence","student_loan_pence","net_pence",
] as const;
export type PayrollEvidenceField = typeof payrollEvidenceFields[number];
export const payrollEvidenceHeader = ["run_id","pay_date","employee_id",...payrollEvidenceFields].join(",");
export const MAX_PAYROLL_EVIDENCE_ROWS = 1000;
export const MAX_PAYROLL_EVIDENCE_BYTES = 1024 * 1024;
type Amounts = Record<PayrollEvidenceField,number>;
export type EvidenceRow = Amounts & {employee_id:string};
export type StoredPayrollRow = {employee_id:string|null} & Record<PayrollEvidenceField,unknown>;
export type RunScope = {id:string;pay_date:string};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validPayrollAmount(field:PayrollEvidenceField,value:unknown): value is number {
  return typeof value==="number" && Number.isSafeInteger(value) && Math.abs(value)<=999999999999 &&
    (value>=0 || field==="tax_pence");
}

/** A deliberately strict, fixed-column interchange format; amounts are integer
 * pence, not decimal pounds. No names, bank details, NI numbers or formulas.
 * Reject the entire source on malformed rows; never silently skip. */
export function parsePayrollEvidence(csv:string,run:RunScope,employeeIds:ReadonlySet<string>): EvidenceRow[] {
  if(csv.length>MAX_PAYROLL_EVIDENCE_BYTES)throw new Error("Evidence file exceeds 1 MB.");
  if(!uuid.test(run.id)||!validAccountingDate(run.pay_date))throw new Error("Current run identity is unavailable.");
  const lines=csv.replace(/^\uFEFF/,"").split(/\r\n|\n|\r/);
  while(lines.length && !lines[lines.length-1].trim())lines.pop();
  if(lines.length<2||lines.length>MAX_PAYROLL_EVIDENCE_ROWS+1)throw new Error("Include one header and 1–1,000 employee rows.");
  const cells=(line:string)=>line.split(",").map(value=>{
    const v=value.trim();
    if(v.startsWith('"')&&v.endsWith('"')&&v.length>=2&&!v.slice(1,-1).includes('"'))return v.slice(1,-1);
    if(v.includes('"'))throw new Error("Invalid quoted field.");
    return v;
  });
  if(cells(lines[0]).join(",")!==payrollEvidenceHeader)throw new Error("Use the exact payroll evidence template columns.");
  const seen=new Set<string>();
  return lines.slice(1).map((line,i)=>{
    const fail=(message:string):never=>{throw new Error("Row "+(i+2)+": "+message);};
    const values=cells(line);
    if(values.length!==3+payrollEvidenceFields.length)fail("Unexpected number of columns.");
    const [runId,payDate,employeeId,...amounts]=values;
    if(runId!==run.id||payDate!==run.pay_date)fail("Run ID or payment date does not match this workpaper.");
    if(!uuid.test(employeeId)||!employeeIds.has(employeeId))fail("Employee is not in the authorised employer roster.");
    if(seen.has(employeeId))fail("Duplicate employee ID.");
    seen.add(employeeId);
    const parsed=Object.fromEntries(payrollEvidenceFields.map((field,index)=>{
      const raw=amounts[index];
      if(!/^-?\d{1,12}$/.test(raw))fail("Enter integer pence for "+field+".");
      const value=Number(raw);
      if(!validPayrollAmount(field,value))fail("Unsupported amount for "+field+".");
      return [field,value];
    })) as Amounts;
    return {employee_id:employeeId,...parsed};
  });
}

export type PayrollDifference = {employeeId:string;kind:"missing_stored"|"missing_evidence"|"duplicate_stored"|"invalid_stored"|"different_amount";field?:PayrollEvidenceField;expected?:number;recorded?:number};
export function comparePayrollEvidence(evidence:readonly EvidenceRow[],stored:readonly StoredPayrollRow[],employeeIds:ReadonlySet<string>) {
  const differences:PayrollDifference[]=[];
  const source=new Map(evidence.map(row=>[row.employee_id,row]));
  if(source.size!==evidence.length||!evidence.length)throw new Error("A non-empty unique evidence source is required.");
  const counts=new Map<string,number>();
  for(const row of stored){
    const id=row.employee_id;
    if(!id||!employeeIds.has(id)){differences.push({employeeId:id??"",kind:"invalid_stored"});continue;}
    counts.set(id,(counts.get(id)??0)+1);
  }
  let matched=0;
  for(const [id,count] of counts)if(count>1)differences.push({employeeId:id,kind:"duplicate_stored"});
  for(const row of stored){
    const id=row.employee_id;
    if(!id||!employeeIds.has(id)||counts.get(id)!==1)continue;
    const expected=source.get(id);
    if(!expected){differences.push({employeeId:id,kind:"missing_evidence"});continue;}
    const before=differences.length;
    for(const field of payrollEvidenceFields){
      const recorded=row[field];
      if(!validPayrollAmount(field,recorded))differences.push({employeeId:id,kind:"invalid_stored",field,expected:expected[field]});
      else if(recorded!==expected[field])differences.push({employeeId:id,kind:"different_amount",field,expected:expected[field],recorded});
    }
    if(differences.length===before)matched++;
  }
  for(const row of evidence)if(!counts.has(row.employee_id))differences.push({employeeId:row.employee_id,kind:"missing_stored"});
  const totals=Object.fromEntries(payrollEvidenceFields.map(field=>[field,evidence.reduce((sum,row)=>sum+row[field],0)])) as Amounts;
  if(!Object.values(totals).every(Number.isSafeInteger))throw new Error("Evidence totals exceed the safe amount range.");
  return {matched,differences,totals,agrees: differences.length===0 && matched===evidence.length};
}
