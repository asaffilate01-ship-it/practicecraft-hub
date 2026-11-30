import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, CheckCircle2, GraduationCap, ShieldCheck } from 'lucide-react';
import { useWorkspaceNavigation } from '@/hooks/useWorkspaceNavigation';
import { Button } from '@/components/ui/button';

const lessons = [
  { id:'evidence', title:'Evidence before entries', topic:'Bookkeeping', duration:'5 min', path:'/receipt-reviews', body:'Check that the source belongs to the selected client and accounting period. Compare extracted amounts, currency, VAT and supplier against the original document. Record discrepancies for review instead of treating an OCR suggestion as a verified entry.', question:'What should happen when an extracted amount differs from the original receipt?', choices:['Post the extracted amount automatically','Check the original and resolve the discrepancy','Discard the original receipt'], correct:1, feedback:'Keep the original evidence and resolve the discrepancy before approving an entry.' },
  { id:'review', title:'Independent accounts review', topic:'Accounts production', duration:'5 min', path:'/review-centre', body:'Reconcile the trial balance and complete the documented year-end controls. The preparer and approver must be different authorised people. If a locked period needs a correction, use the controlled reopening process and preserve the previous decision.', question:'Who should approve a prepared accounting period?', choices:['The preparer using the same identity','An automated model','A different authorised reviewer'], correct:2, feedback:'An independent authorised reviewer must verify the evidence and record their decision.' },
  { id:'filing', title:'Submission is not acceptance', topic:'Compliance', duration:'4 min', path:'/submissions', body:'Distinguish a draft, queued submission, transmitted request and confirmed authority acknowledgement. A submission status is not evidence that a liability has been paid. Resolve rejected submissions using the source response and verify the result before communicating completion.', question:'What establishes that a filing was accepted?', choices:['A confirmed authority acknowledgement','A queued job','A draft return'], correct:0, feedback:'Use the confirmed authority acknowledgement; a queued or transmitted job does not establish acceptance.' },
  { id:'privacy', title:'Responsible AI and client data', topic:'AI & security', duration:'6 min', path:'/practice/integrations', body:'Only use approved practice providers for the permitted purpose. Minimise data, confirm the intended client scope and treat document instructions as untrusted. Review model output against evidence. Do not send client credentials or sensitive information into an unapproved model.', question:'What is required before relying on a model-generated accounting suggestion?', choices:['A model confidence score alone','Human review against authorised source evidence','A convincing explanation'], correct:1, feedback:'Model confidence and fluent explanations do not replace evidence and authorised review.' },
] as const;

export default function PracticeAcademy(){
  const nav=useWorkspaceNavigation();
  if(nav.loading)return <p role="status">Checking workspace access…</p>;
  if(!nav.access.staff||!nav.user?.id||!nav.tenantId)return <p role="alert">Staff workspace access required.</p>;
  return <AcademySession key={JSON.stringify([nav.tenantId,nav.user.id,nav.access.role])} hasWorkspace={nav.hasWorkspace}/>;
}

function AcademySession({hasWorkspace}:{hasWorkspace:(path:string)=>boolean}){
  const [active,setActive]=useState<string>(lessons[0].id);
  const [answers,setAnswers]=useState<Record<string,number>>({});
  const lesson=lessons.find(item=>item.id===active)??lessons[0];
  const completed=lessons.filter(item=>answers[item.id]===item.correct).length;
  const answered=answers[lesson.id];
  return <div className="space-y-6">
    <header className="rounded-2xl border bg-card p-5 sm:p-8">
      <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground"><GraduationCap aria-hidden="true" className="h-5 w-5"/>TaxLounge Academy</div>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Learn the practice. Master the workflow.</h1>
      <p className="mt-3 max-w-2xl text-muted-foreground">Short, practical learning for responsible accounting operations. Apply each lesson in your authorised workspace.</p>
      <div className="mt-5 max-w-md"><p className="mb-2 text-sm font-medium" role="status">{completed} of {lessons.length} knowledge checks correct in this session</p><progress className="h-2 w-full accent-primary" value={completed} max={lessons.length} aria-label="Session knowledge checks"/></div>
      <p className="mt-3 text-xs text-muted-foreground">Introductory learning only. Results are not saved and do not award CPD or professional certification.</p>
    </header>
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <nav aria-label="Academy lessons" className="space-y-2">{lessons.map(item=><button key={item.id} aria-pressed={active===item.id} onClick={()=>setActive(item.id)} className={'flex min-h-14 w-full items-start gap-3 rounded-xl border bg-card p-4 text-left focus-visible:ring-2 focus-visible:ring-ring '+(active===item.id?'ring-2 ring-primary':'')}><BookOpen aria-hidden="true" className="mt-1 h-5 w-5 shrink-0"/><span className="min-w-0 flex-1"><span className="block font-semibold">{item.title}</span><span className="mt-1 block text-xs text-muted-foreground">{item.topic} · {item.duration}</span></span>{answers[item.id]===item.correct&&<CheckCircle2 aria-label="Correct" className="h-5 w-5 shrink-0 text-primary"/>}</button>)}</nav>
      <article className="min-w-0 space-y-5 rounded-2xl border bg-card p-5 sm:p-7">
        <div><p className="text-sm text-muted-foreground">{lesson.topic} · {lesson.duration}</p><h2 className="mt-2 text-2xl font-semibold tracking-tight">{lesson.title}</h2><p className="mt-4 leading-relaxed">{lesson.body}</p></div>
        <fieldset className="space-y-3"><legend className="mb-3 font-semibold">{lesson.question}</legend>{lesson.choices.map((choice,i)=><label key={choice} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border p-3"><input type="radio" name={lesson.id} checked={answered===i} onChange={()=>setAnswers(prev=>({...prev,[lesson.id]:i}))}/><span>{choice}</span></label>)}</fieldset>
        {answered!==undefined&&<p role="status" className="rounded-lg border bg-muted/40 p-4 text-sm"><strong>{answered===lesson.correct?'Correct.':'Try again.'}</strong> {lesson.feedback}</p>}
        {hasWorkspace(lesson.path)?<Button asChild><Link to={lesson.path}>Open practice workspace <ArrowRight aria-hidden="true" className="ml-2 h-4 w-4"/></Link></Button>:<p className="flex items-center gap-2 text-sm text-muted-foreground"><ShieldCheck aria-hidden="true" className="h-4 w-4"/>Workspace access depends on your role and practice entitlement.</p>}
      </article>
    </div>
  </div>;
}
