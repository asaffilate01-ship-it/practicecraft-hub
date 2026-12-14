import {useQuery} from "@tanstack/react-query";
import {Button} from "@/components/ui/button";
import {useAuth} from "@/contexts/AuthContext";
import {usePermissions} from "@/hooks/usePermissions";
import {supabase} from "@/integrations/supabase/client";
import {inspectJournalEvidence,JOURNAL_REVIEW_LIMIT} from "@/lib/journalEvidenceReview";

const money=(pence:number|null)=>pence===null?"Not verified":new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"}).format(pence/100);
export function JournalEvidenceReview({journalId,clientId,onClose}:{journalId:string;clientId:string;onClose:()=>void}) {
 const {user}=useAuth();
 const {tenantId,userKind,role,loading,can}=usePermissions();
 const allowed=!!user&&!!tenantId&&!!clientId&&!!journalId&&!!role&&!loading&&userKind==="staff"&&can("ledger","view");
 const review=useQuery({
  queryKey:["exact-journal-evidence",tenantId,user?.id,role,clientId,journalId,allowed],
  enabled:allowed,staleTime:0,gcTime:0,refetchOnMount:"always",retry:false,
  queryFn:async()=>{
   if(!allowed||!tenantId||!user)throw Error("Journal review unavailable");
   const confirmIdentity=async()=>{const identity=await supabase.auth.getUser();if(identity.error||identity.data.user?.id!==user.id)throw Error("Account changed");};
   await confirmIdentity();
   const header=await supabase.from("journal_entries").select("id,tenant_id,client_id,entry_date,reference,is_posted,updated_at").eq("id",journalId).eq("tenant_id",tenantId).eq("client_id",clientId).single();
   if(header.error||!header.data)throw Error("Journal header unavailable");
   const lines=await supabase.from("journal_lines").select("id,journal_entry_id,account_id,debit,credit,chart_of_accounts(id,tenant_id,code,name),journal_entries!inner(tenant_id,client_id)",{count:"exact"}).eq("journal_entry_id",journalId).eq("journal_entries.tenant_id",tenantId).eq("journal_entries.client_id",clientId).order("id").limit(JOURNAL_REVIEW_LIMIT);
   if(lines.error)throw Error("Journal lines unavailable");
   const checked=await supabase.from("journal_entries").select("id,tenant_id,client_id,entry_date,reference,is_posted,updated_at").eq("id",journalId).eq("tenant_id",tenantId).eq("client_id",clientId).single();
   await confirmIdentity();
   if(checked.error||!checked.data||JSON.stringify(checked.data)!==JSON.stringify(header.data))throw Error("Journal changed during review");
   return inspectJournalEvidence({tenantId,clientId,journalId},checked.data,lines.data,lines.count);
  },
 });
 const result=allowed&&!review.isFetching&&!review.isError?review.data:null;
 return <section aria-labelledby="journal-evidence-title" className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
  <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 id="journal-evidence-title" className="font-semibold">Journal evidence review</h3><p className="text-xs text-muted-foreground break-all">Journal reference ID: {journalId}</p></div><div className="flex flex-wrap gap-2"><Button variant="outline" type="button" className="min-h-11" disabled={!allowed||review.isFetching} onClick={()=>void review.refetch()}>Refresh evidence</Button><Button variant="ghost" type="button" className="min-h-11" onClick={onClose}>Close review</Button></div></div>
  {!allowed?<p role="alert" className="text-sm">Journal review unavailable for this account or role.</p>:review.isFetching||review.isPending?<p role="status" className="text-sm">Checking authorised journal and visible lines…</p>:review.isError?<p role="alert" className="text-sm text-destructive">Journal evidence could not be checked. No balance conclusion is available.</p>:result?.status==="unavailable"?<p role="alert" className="text-sm text-destructive">{result.reason}</p>:result?<div className="space-y-2">
   <p className="text-sm font-medium">{result.status==="balanced"?"Retrieved lines balance":result.status==="incomplete"?"Incomplete or unbalanced journal":"Invalid line amounts"} · {result.recordedPosted?"Recorded as posted":"Recorded as draft"}</p>
   <p className="text-xs text-muted-foreground">{result.date} · {result.reference||"No recorded reference"} · {result.lineCount} visible lines</p>
   <dl className="grid grid-cols-2 gap-3"><div className="rounded-lg border p-3"><dt className="text-xs text-muted-foreground">Retrieved debits</dt><dd className="font-semibold tabular-nums">{money(result.debitPence)}</dd></div><div className="rounded-lg border p-3"><dt className="text-xs text-muted-foreground">Retrieved credits</dt><dd className="font-semibold tabular-nums">{money(result.creditPence)}</dd></div></dl>
  </div>:null}
  <p className="text-xs text-muted-foreground">Read-only review of up to 100 visible lines. This is not an atomic snapshot, independent posting approval, bank reconciliation or proof of complete database access. It does not modify or retry an accounting entry.</p>
 </section>;
}
