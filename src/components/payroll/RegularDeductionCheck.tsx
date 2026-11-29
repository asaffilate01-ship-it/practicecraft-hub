import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { parsePence } from "@/lib/quickEntry";
import { regularDeductionCheck, payrollRateSource, payrollNiSource, payrollLoanSource } from "@/lib/payrollPreparation";

const currency = (pence:number) => new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"}).format(pence/100);

export function RegularDeductionCheck({employee}:{employee:{pay_method?:string;ni_category?:string;is_director?:boolean}}) {
  const [payDate,setPayDate]=useState("");
  const [ni,setNi]=useState("");
  const [loan,setLoan]=useState("");
  const [plan,setPlan]=useState("");
  const [postgrad,setPostgrad]=useState("");
  const [confirmed,setConfirmed]=useState(false);
  const change=(setter:(v:string)=>void)=>(v:string)=>{setter(v);setConfirmed(false);};
  let result:ReturnType<typeof regularDeductionCheck>|undefined;
  let error="";
  if(confirmed)try{
    if(!plan||!postgrad)throw new Error("Confirm the loan plan and postgraduate loan status.");
    result=regularDeductionCheck({payDate,frequency:employee.pay_method??"",niCategory:employee.ni_category??"",director:employee.is_director!==false,confirmed,niEarningsPence:parsePence(ni),loanEarningsPence:parsePence(loan),loanPlan:plan,postgraduate:postgrad==="yes"});
  }catch(e){error=e instanceof Error?e.message:"Calculation unavailable";}
  return <Card><CardHeader><CardTitle className="text-base">2026/27 deduction check</CardTitle><CardDescription>Regular weekly or monthly category A, non-director earnings only. This is a comparison workpaper, not a payroll calculation or payslip.</CardDescription></CardHeader><CardContent className="space-y-4">
    <p className="text-sm">Recorded frequency: {employee.pay_method??"Unknown"} · NI category: {employee.ni_category??"Unknown"} · Director: {employee.is_director===true?"Yes":employee.is_director===false?"No":"Unknown"}</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="space-y-1 text-sm">Payment date<Input type="date" value={payDate} onChange={e=>change(setPayDate)(e.target.value)}/></label>
      <label className="space-y-1 text-sm">NI-able earnings (£)<Input inputMode="decimal" value={ni} onChange={e=>change(setNi)(e.target.value)}/></label>
      <label className="space-y-1 text-sm">Loan deduction earnings (£)<Input inputMode="decimal" value={loan} onChange={e=>change(setLoan)(e.target.value)}/></label>
      <div className="space-y-1"><label className="text-sm">Student loan plan</label><Select value={plan} onValueChange={change(setPlan)}><SelectTrigger><SelectValue placeholder="Confirm plan"/></SelectTrigger><SelectContent>{[["none","No student loan"],["plan_1","Plan 1"],["plan_2","Plan 2"],["plan_4","Plan 4"],["plan_5","Plan 5"]].map(([id,label])=><SelectItem key={id} value={id}>{label}</SelectItem>)}</SelectContent></Select></div>
      <div className="space-y-1"><label className="text-sm">Postgraduate loan</label><Select value={postgrad} onValueChange={change(setPostgrad)}><SelectTrigger><SelectValue placeholder="Confirm status"/></SelectTrigger><SelectContent><SelectItem value="yes">Yes</SelectItem><SelectItem value="no">No</SelectItem></SelectContent></Select></div>
    </div>
    <label className="flex gap-2 items-start text-sm"><Checkbox checked={confirmed} onCheckedChange={v=>setConfirmed(v===true)}/>I have checked the earnings bases, loan instructions and category; no special earnings-period, director, priority-order or other exceptional rules apply.</label>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="grid gap-2 sm:grid-cols-2">{[["Employee NI",result?.employeeNiPence],["Employer NI before reliefs",result?.employerNiPence],["Student loan",result?.studentLoanPence],["Postgraduate loan",result?.postgraduatePence]].map(([label,value])=><div key={String(label)} className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="font-semibold tabular-nums">{typeof value==="number"?currency(value):"—"}</p></div>)}</div>
    <p className="text-xs text-muted-foreground">PAYE, net pay, pensions, statutory pay and other deductions remain unavailable. Nothing is saved or released from this check. <a className="underline" href={payrollRateSource} target="_blank" rel="noreferrer">HMRC thresholds</a> · <a className="underline" href={payrollNiSource} target="_blank" rel="noreferrer">NI calculation guidance</a> · <a className="underline" href={payrollLoanSource} target="_blank" rel="noreferrer">Loan deduction guidance</a>.</p>
  </CardContent></Card>;
}
