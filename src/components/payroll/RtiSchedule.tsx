import { useState } from "react";
import { Card, CardHeader, CardContent, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Link } from "react-router-dom";
import { usePermissions } from "@/hooks/usePermissions";

interface RtiScheduleProps { payRuns:any[]; frequency:string; taxYear:string; employerName?:string }

export function RtiSchedule({payRuns}:RtiScheduleProps) {
  const {can}=usePermissions();
  const [year,setYear]=useState("all");
  const [employer,setEmployer]=useState("all");
  const years=[...new Set(payRuns.map(r=>String(r.tax_year??"")).filter(Boolean))].sort().reverse();
  const employers=[...new Map(payRuns.map(r=>[String(r.employer_id),String(r.payroll_employers?.employer_name??"Recorded employer")])).entries()];
  const rows=payRuns.filter(r=>(year==="all"||r.tax_year===year)&&(employer==="all"||r.employer_id===employer));
  return <Card className="workspace-panel"><CardHeader><CardTitle className="text-base">RTI preparation schedule</CardTitle><CardDescription>Separate recorded runs by employer and tax year. Filing acceptance must be checked against the actual submission job and HMRC acknowledgement.</CardDescription></CardHeader>
    <CardContent className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Select value={year} onValueChange={setYear}><SelectTrigger aria-label="Tax year"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">All recorded tax years</SelectItem>{years.map(y=><SelectItem key={y} value={y}>{y}</SelectItem>)}</SelectContent></Select>
        <Select value={employer} onValueChange={setEmployer}><SelectTrigger aria-label="Employer"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">All visible employers</SelectItem>{employers.map(([id,name])=><SelectItem key={id} value={id}>{name}</SelectItem>)}</SelectContent></Select>
      </div>
      <p className="text-xs text-muted-foreground">Batch filing is not available from this schedule. EPS requirements are not inferred from missing records.</p>
      <div className="overflow-x-auto"><Table><TableHeader><TableRow>{["Employer","Pay date","Tax year / period","Frequency","Recorded run status","Submission evidence","Review"].map(h=><TableHead key={h}>{h}</TableHead>)}</TableRow></TableHeader><TableBody>
        {rows.map(r=><TableRow key={r.id}><TableCell>{r.payroll_employers?.employer_name??"—"}</TableCell><TableCell className="whitespace-nowrap">{r.pay_date}</TableCell><TableCell>{r.tax_year} · P{r.tax_period}</TableCell><TableCell>{r.pay_frequency}</TableCell><TableCell><Badge variant="outline">{r.status}</Badge></TableCell><TableCell>{r.fps_submission_job_id&&can("submissions","view")?<Button asChild variant="outline" size="sm"><Link to={`/submissions/jobs/${r.fps_submission_job_id}`}>Check FPS job</Link></Button>:<span className="text-sm text-muted-foreground">Not verified here</span>}</TableCell><TableCell><Button asChild variant="outline" size="sm"><Link to={`/payroll/runs/${r.id}`}>Review run</Link></Button></TableCell></TableRow>)}
        {!rows.length&&<TableRow><TableCell colSpan={7} className="py-8 text-center text-muted-foreground">No matching payroll records.</TableCell></TableRow>}
      </TableBody></Table></div>
    </CardContent></Card>;
}
