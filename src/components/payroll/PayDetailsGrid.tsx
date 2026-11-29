import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Link } from "react-router-dom";

const money=(value:unknown)=>typeof value==="number"&&Number.isSafeInteger(value)?new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"}).format(value/100):"—";
interface PayDetailsGridProps {
  employees:any[]; payRuns:any[]; payslips:any[]; frequency:string; taxYear:string;
  onEditPayslip?:(employeeId:string,period:number,payslip:any)=>void;
}

export function PayDetailsGrid({employees,payRuns,payslips}:PayDetailsGridProps) {
  const [year,setYear]=useState("all");
  const [employer,setEmployer]=useState("all");
  const [search,setSearch]=useState("");
  const years=[...new Set(payRuns.map(r=>String(r.tax_year??"")).filter(Boolean))].sort().reverse();
  const employers=[...new Map(payRuns.map(r=>[String(r.employer_id),String(r.payroll_employers?.employer_name??"Recorded employer")])).entries()];
  const byRun=new Map(payRuns.map(r=>[r.id,r]));
  const byEmployee=new Map(employees.map(e=>[e.id,e]));
  const records=payslips.flatMap(slip=>{
    const run=byRun.get(slip.pay_run_id);
    if(!run||(year!=="all"&&run.tax_year!==year)||(employer!=="all"&&run.employer_id!==employer))return [];
    const emp=byEmployee.get(slip.employee_id);
    if(emp&&emp.employer_id!==run.employer_id)return [];
    if(search&&!String(slip.employee_name??"").toLowerCase().includes(search.toLowerCase()))return [];
    return [{slip,run}];
  }).sort((a,b)=>String(b.run.pay_date).localeCompare(String(a.run.pay_date))||String(a.slip.employee_name).localeCompare(String(b.slip.employee_name)));
  return <Card className="workspace-panel"><CardHeader><CardTitle className="text-base">Recorded pay details</CardTitle><CardDescription>One row per stored payslip. Select an employer and tax year. These are recorded amounts, not recalculated or certified payroll figures.</CardDescription></CardHeader><CardContent className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-3"><Input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search employee" aria-label="Search employee"/>
      <Select value={year} onValueChange={setYear}><SelectTrigger aria-label="Tax year"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">All recorded tax years</SelectItem>{years.map(y=><SelectItem key={y} value={y}>{y}</SelectItem>)}</SelectContent></Select>
      <Select value={employer} onValueChange={setEmployer}><SelectTrigger aria-label="Employer"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">All visible employers</SelectItem>{employers.map(([id,name])=><SelectItem key={id} value={id}>{name}</SelectItem>)}</SelectContent></Select>
    </div>
    <div className="overflow-x-auto"><Table><TableHeader><TableRow>{["Employee","Employer","Payment date","Tax year / period","Gross","PAYE","Employee NI","Net","Record"].map(label=><TableHead key={label}>{label}</TableHead>)}</TableRow></TableHeader><TableBody>
      {records.map(({slip,run})=><TableRow key={slip.id}><TableCell className="font-medium">{slip.employee_name??"—"}</TableCell><TableCell>{run.payroll_employers?.employer_name??"—"}</TableCell><TableCell className="whitespace-nowrap">{run.pay_date}</TableCell><TableCell className="whitespace-nowrap">{run.tax_year} · P{run.tax_period}</TableCell><TableCell>{money(slip.gross_pence)}</TableCell><TableCell>{money(slip.tax_pence)}</TableCell><TableCell>{money(slip.ni_employee_pence)}</TableCell><TableCell>{money(slip.net_pence)}</TableCell><TableCell><Button variant="outline" size="sm" asChild><Link to={`/payroll/runs/${run.id}`}>Review</Link></Button></TableCell></TableRow>)}
      {!records.length&&<TableRow><TableCell colSpan={9} className="py-8 text-center text-muted-foreground">No payslip records match these filters.</TableCell></TableRow>}
    </TableBody></Table></div>
    <p className="text-xs text-muted-foreground">{records.length} visible payslip records. Corrections and repeated pay periods remain separate. No inferred year-to-date total or HMRC acceptance is displayed.</p>
  </CardContent></Card>;
}
