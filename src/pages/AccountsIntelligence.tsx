import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { usePermissions } from "@/hooks/usePermissions";
import { useClientContext } from "@/contexts/ClientContext";
import { evidenceReviewMetrics, exactConfirmationCoverage, requireReviewScope, isEditableReviewStatus, reviewNote } from "@/lib/accountsReviewIntegrity";
import { parsePence } from "@/lib/quickEntry";
import { confirmationQuestion, validatedConfirmation, isDocumentedConfirmation } from "@/lib/accountsConfirmations";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Check,
  CheckCircle2,
  CircleDollarSign,
  FileSearch,
  Files,
  FolderOpen,
  ListChecks,
  Plus,
  RefreshCw,
  Scale,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";

type ReviewStatus = "suggested" | "confirmed" | "rejected";
type DuplicateStatus = "open" | "confirmed_duplicate" | "not_duplicate";

const money = (pence: number | null | undefined) =>
  Number.isSafeInteger(pence) ? new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(pence! / 100) : "—";

const shortDate = (value: string | null | undefined) =>
  value ? new Date(`${value}T00:00:00`).toLocaleDateString("en-GB") : "—";

const statusBadge = (status: string) => {
  if (["confirmed", "complete", "approved", "posted"].includes(status)) return "default" as const;
  if (["rejected", "blocked", "confirmed_duplicate"].includes(status)) return "destructive" as const;
  return "secondary" as const;
};

export default function AccountsIntelligence() {
  const { user } = useAuth();
  const { tenantId, userKind, role, can, loading: permissionsLoading } = usePermissions();
  const mayView = !!user && !!tenantId && userKind === "staff" && !permissionsLoading && can("accounts", "view");
  const mayPrepare = mayView && can("accounts", "prepare");
  const [confirmationDrafts, setConfirmationDrafts] = useState<Record<string, { status: string; notes: string; version: string }>>({});
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const {selectedClientId,selectClient}=useClientContext();
  const clientId=params.get("client")??selectedClientId??"";
  const periodId=params.get("period")??"";
  const setPeriodId=(value:string)=>{const next=new URLSearchParams(params);if(clientId)next.set("client",clientId);if(value)next.set("period",value);else next.delete("period");setParams(next);};
  const [decision,setDecision]=useState<{kind:"match"|"duplicate"|"judgement";id:string;status:string;version:string;scope:string}|null>(null);
  const [decisionNote,setDecisionNote]=useState("");
  const [uncertain,setUncertain]=useState(false);
  const [showJudgement, setShowJudgement] = useState(false);
  const [judgement, setJudgement] = useState({
    type: "capex",
    title: "",
    amount: "",
    description: "",
  });

  const clientsQ=useQuery({queryKey:["accounts-intelligence-clients",tenantId,user?.id,mayView],enabled:mayView,queryFn:async()=>{
    const result=await supabase.from("clients").select("id,legal_name,entity_type",{count:"exact"}).eq("tenant_id",tenantId!).eq("status","active").order("legal_name").limit(500);
    if(result.error||result.count==null||result.data.length!==result.count)throw new Error("Complete authorised client list unavailable.");
    return result.data;
  }});
  const clients=mayView&&clientsQ.isSuccess&&!clientsQ.isError?clientsQ.data:[];
  const selectedClient=clients.find(c=>c.id===clientId);
  useEffect(()=>{if(selectedClient&&selectedClient.id!==selectedClientId)selectClient(selectedClient.id,selectedClient.legal_name);},[selectedClient,selectedClientId,selectClient]);
  const periodsQ=useQuery({queryKey:["accounts-intelligence-periods",tenantId,user?.id,clientId],enabled:mayView&&!!selectedClient,queryFn:async()=>{
    const result=await supabase.from("accounts_periods").select("id,tenant_id,client_id,period_start,period_end,accounts_standard,status",{count:"exact"}).eq("tenant_id",tenantId!).eq("client_id",clientId).order("period_end",{ascending:false}).limit(250);
    if(result.error||result.count==null||result.data.length!==result.count)throw new Error("Complete accounting period list unavailable.");
    return result.data;
  }});
  const periods=periodsQ.isSuccess&&!periodsQ.isError?periodsQ.data:[];
  const selectedPeriod=periods.find(p=>p.id===periodId);
  const scoped=mayView&&!!selectedClient&&!!selectedPeriod;
  const scopeKey=scoped?JSON.stringify([tenantId,user?.id,clientId,periodId,selectedPeriod.period_start,selectedPeriod.period_end]):"";
  const latest=useRef({scopeKey,mayPrepare});latest.current={scopeKey,mayPrepare};
  useEffect(()=>{latest.current={scopeKey,mayPrepare};return()=>{latest.current={scopeKey:"",mayPrepare:false};};},[scopeKey,mayPrepare]);
  useEffect(()=>{setConfirmationDrafts({});setDecision(null);setDecisionNote("");setShowJudgement(false);setJudgement({type:"capex",title:"",amount:"",description:""});setUncertain(false);},[scopeKey]);
  const controlQ=useQuery({queryKey:["review-compliance-control",tenantId,user?.id,clientId,periodId],enabled:scoped,queryFn:async()=>{
    const result=await supabase.from("accounts_compliance_profiles").select("status,updated_at").eq("tenant_id",tenantId!).eq("period_id",periodId).maybeSingle();
    if(result.error)throw result.error;
    return result.data;
  }});
  const writeable=scoped&&mayPrepare&&!uncertain&&controlQ.isSuccess&&!controlQ.isError&&isEditableReviewStatus(controlQ.data?.status)&&["open","in_progress"].includes(selectedPeriod?.status??"");
  const matchesQ=useQuery({queryKey:["evidence-matches",periodId,tenantId,clientId,user?.id],enabled:scoped&&can("documents","view")&&can("ledger","view"),queryFn:async()=>{
    const result=await supabase.from("evidence_matches").select("id,bank_transaction_id,document_id,match_type,confidence,status,review_notes,reviewed_at,updated_at",{count:"exact"}).eq("tenant_id",tenantId!).eq("client_id",clientId).eq("period_id",periodId).order("confidence",{ascending:false}).limit(1000);
    if(result.error||result.count==null||result.data.length!==result.count)throw new Error("Complete evidence match list unavailable.");
    return result.data;
  }});
  const duplicatesQ=useQuery({queryKey:["duplicate-candidates",periodId,tenantId,clientId,user?.id],enabled:scoped&&can("documents","view"),queryFn:async()=>{
    const result=await supabase.from("duplicate_candidates").select("id,primary_document_id,candidate_document_id,confidence,detection_method,status,review_notes,reviewed_at,updated_at",{count:"exact"}).eq("tenant_id",tenantId!).eq("client_id",clientId).eq("period_id",periodId).order("confidence",{ascending:false}).limit(1000);
    if(result.error||result.count==null||result.data.length!==result.count)throw new Error("Complete duplicate list unavailable.");
    return result.data;
  }});
  const judgementsQ=useQuery({queryKey:["accounting-judgements",periodId,tenantId,clientId,user?.id],enabled:scoped,queryFn:async()=>{
    const result=await supabase.from("accounting_judgements").select("id,judgement_type,title,description,amount_pence,status,created_by_user_id,reviewed_by_user_id,reviewed_at,updated_at,data_json",{count:"exact"}).eq("tenant_id",tenantId!).eq("client_id",clientId).eq("period_id",periodId).order("created_at",{ascending:false}).limit(1000);
    if(result.error||result.count==null||result.data.length!==result.count)throw new Error("Complete judgement list unavailable.");
    return result.data;
  }});
  const checksQ=useQuery({queryKey:["year-end-checks",periodId,tenantId,clientId,user?.id],enabled:scoped,queryFn:async()=>{
    const result=await supabase.from("year_end_checks").select("*",{count:"exact"}).eq("tenant_id",tenantId!).eq("client_id",clientId).eq("period_id",periodId).order("category").order("title").limit(200);
    if(result.error||result.count==null||result.data.length!==result.count)throw new Error("Complete confirmation list unavailable.");
    return result.data;
  }});
  const documentsQ=useQuery({queryKey:["accounts-intelligence-documents",tenantId,user?.id,clientId],enabled:scoped&&can("documents","view"),queryFn:async()=>{
    const result=await supabase.from("documents").select("id,filename,document_type,status,updated_at",{count:"exact"}).eq("tenant_id",tenantId!).eq("client_id",clientId).in("status",["pending","processed"]).order("created_at",{ascending:false}).limit(1000);
    if(result.error||result.count==null||result.data.length!==result.count)throw new Error("Complete document list unavailable.");
    return result.data;
  }});
  const transactionsQ=useQuery({queryKey:["accounts-intelligence-transactions",tenantId,user?.id,clientId,periodId,selectedPeriod?.period_start,selectedPeriod?.period_end],enabled:scoped&&can("ledger","view"),queryFn:async()=>{
    const result=await supabase.from("bank_transactions").select("id,transaction_date,description,amount_pence,reference,categorisation_status,updated_at",{count:"exact"}).eq("tenant_id",tenantId!).eq("client_id",clientId).gte("transaction_date",selectedPeriod!.period_start).lte("transaction_date",selectedPeriod!.period_end).order("transaction_date",{ascending:false}).limit(1000);
    if(result.error||result.count==null||result.data.length!==result.count)throw new Error("Complete period transaction list unavailable.");
    return result.data;
  }});
  const matches=scoped&&can("documents","view")&&can("ledger","view")&&matchesQ.isSuccess&&!matchesQ.isError?matchesQ.data:[];
  const duplicates=scoped&&can("documents","view")&&duplicatesQ.isSuccess&&!duplicatesQ.isError?duplicatesQ.data:[];
  const judgements=scoped&&judgementsQ.isSuccess&&!judgementsQ.isError?judgementsQ.data:[];
  const checks=scoped&&checksQ.isSuccess&&!checksQ.isError?checksQ.data:[];
  const documents=scoped&&can("documents","view")&&documentsQ.isSuccess&&!documentsQ.isError?documentsQ.data:[];
  const transactions=scoped&&can("ledger","view")&&transactionsQ.isSuccess&&!transactionsQ.isError?transactionsQ.data:[];
  const checksReady=checksQ.isSuccess&&!checksQ.isError;
  const checksError=checksQ.isError,checksLoading=checksQ.isLoading,refetchChecks=checksQ.refetch;
  const matchesLoading=matchesQ.isLoading;
  const duplicateSourcesReady=can("documents","view")&&duplicatesQ.isSuccess&&!duplicatesQ.isError&&documentsQ.isSuccess&&!documentsQ.isError;
  const sourcesReady=can("documents","view")&&can("ledger","view")&&matchesQ.isSuccess&&!matchesQ.isError&&duplicatesQ.isSuccess&&!duplicatesQ.isError&&documentsQ.isSuccess&&!documentsQ.isError&&transactionsQ.isSuccess&&!transactionsQ.isError;
  const reviewManager=["manager","firm_owner","super_admin"].includes(role??"");
  async function confirmWrite(){
    if(!writeable||!scopeKey||!user||latest.current.scopeKey!==scopeKey||!latest.current.mayPrepare)throw new Error("This accounting period is not editable.");
    const identity=await supabase.auth.getUser();
    if(identity.error||identity.data.user?.id!==user.id||latest.current.scopeKey!==scopeKey||!latest.current.mayPrepare)throw new Error("Session or period changed.");
    const [period,control]=await Promise.all([
      supabase.from("accounts_periods").select("id,tenant_id,client_id,period_start,period_end,status").eq("tenant_id",tenantId!).eq("client_id",clientId).eq("id",periodId).single(),
      supabase.from("accounts_compliance_profiles").select("status").eq("tenant_id",tenantId!).eq("period_id",periodId).maybeSingle(),
    ]);
    if(period.error||!period.data||control.error||latest.current.scopeKey!==scopeKey||!latest.current.mayPrepare)throw new Error("Period status could not be confirmed.");
    requireReviewScope({tenantId:tenantId!,clientId,periodId,start:selectedPeriod!.period_start,end:selectedPeriod!.period_end},period.data,control.data);
  }

  const documentMap = useMemo(() => new Map(documents.map((document) => [document.id, document])), [documents]);
  const transactionMap = useMemo(() => new Map(transactions.map((transaction) => [transaction.id, transaction])), [transactions]);

  const invalidateWorkspace=async()=>{await Promise.all(["evidence-matches","duplicate-candidates","accounting-judgements","year-end-checks","accounts-wizard-evidence","review-compliance-control","accounts-compliance","accounts-periods","practice-operations"].map(key=>queryClient.invalidateQueries({queryKey:[key]})));};
  const seedChecks=useMutation({mutationFn:async()=>{
    await confirmWrite();
    const result=await supabase.rpc("seed_year_end_checks",{p_period_id:periodId});
    if(result.error)throw result.error;
  },onSuccess:async()=>{await invalidateWorkspace();toast.success("Year-end checklist initialised. No accounting entries were posted.");},onError:(error:Error)=>toast.error(error.message)});
  const saveDecision=useMutation({mutationFn:async()=>{
    if(!decision||decision.scope!==scopeKey)throw new Error("Choose a current review record.");
    const note=reviewNote(decisionNote);
    await confirmWrite();
    const reviewed={reviewed_by_user_id:user!.id,reviewed_at:new Date().toISOString()};
    const verifyDoc=async(id:string)=>{const shown=documentMap.get(id);if(!shown)throw new Error("Source document unavailable.");const fresh=await supabase.from("documents").select("id,updated_at,status").eq("tenant_id",tenantId!).eq("client_id",clientId).eq("id",id).single();if(fresh.error||!fresh.data||fresh.data.updated_at!==shown.updated_at||fresh.data.status!==shown.status||latest.current.scopeKey!==scopeKey)throw new Error("Source document changed; review the current evidence.");};
    let result:{data:unknown;error:unknown};
    if(decision.kind==="match"){
      const row=matches.find(m=>m.id===decision.id&&m.updated_at===decision.version&&m.status==="suggested");
      if(!sourcesReady||!row||!transactionMap.has(row.bank_transaction_id)||!documentMap.has(row.document_id)||!["confirmed","rejected"].includes(decision.status))throw new Error("Match or source records unavailable; review the current evidence.");
      await verifyDoc(row.document_id);
      const shown=transactionMap.get(row.bank_transaction_id)!;
      const fresh=await supabase.from("bank_transactions").select("id,updated_at,transaction_date,amount_pence").eq("tenant_id",tenantId!).eq("client_id",clientId).eq("id",row.bank_transaction_id).single();
      if(fresh.error||!fresh.data||fresh.data.updated_at!==shown.updated_at||fresh.data.transaction_date!==shown.transaction_date||fresh.data.amount_pence!==shown.amount_pence)throw new Error("Bank source changed; review again.");
      await confirmWrite();
      result=await supabase.from("evidence_matches").update({...reviewed,status:decision.status,review_notes:note}).eq("tenant_id",tenantId!).eq("client_id",clientId).eq("period_id",periodId).eq("id",row.id).eq("updated_at",row.updated_at).eq("status","suggested").select("id").single();
    }else if(decision.kind==="duplicate"){
      const row=duplicates.find(m=>m.id===decision.id&&m.updated_at===decision.version&&m.status==="open");
      if(!duplicateSourcesReady||!row||!documentMap.has(row.primary_document_id)||!documentMap.has(row.candidate_document_id)||row.primary_document_id===row.candidate_document_id||!["confirmed_duplicate","not_duplicate"].includes(decision.status))throw new Error("Duplicate or source records unavailable.");
      await Promise.all([verifyDoc(row.primary_document_id),verifyDoc(row.candidate_document_id)]);
      await confirmWrite();
      result=await supabase.from("duplicate_candidates").update({...reviewed,status:decision.status,review_notes:note}).eq("tenant_id",tenantId!).eq("client_id",clientId).eq("period_id",periodId).eq("id",row.id).eq("updated_at",row.updated_at).eq("status","open").select("id").single();
    }else{
      const row=judgements.find(m=>m.id===decision.id&&m.updated_at===decision.version&&m.status==="proposed");
      if(!reviewManager||!row||!row.created_by_user_id||row.created_by_user_id===user!.id||!["approved","rejected"].includes(decision.status))throw new Error("A different authorised manager must review a documented preparer's judgement.");
      result=await supabase.from("accounting_judgements").update({...reviewed,status:decision.status,data_json:{...(row.data_json&&typeof row.data_json==="object"&&!Array.isArray(row.data_json)?row.data_json:{}),review_note:note}}).eq("tenant_id",tenantId!).eq("client_id",clientId).eq("period_id",periodId).eq("id",row.id).eq("updated_at",row.updated_at).eq("status","proposed").select("id").single();
    }
    if(result.error||!result.data){setUncertain(true);throw new Error("Decision save was not confirmed; reconcile the record before retrying.");}
  },onSuccess:async()=>{await invalidateWorkspace();setDecision(null);setDecisionNote("");toast.success("Review decision recorded. Nothing was posted.");},onError:(error:Error)=>{void invalidateWorkspace();toast.error(error.message);}});
  const openDecision=(kind:"match"|"duplicate"|"judgement",row:{id:string;updated_at:string},status:string)=>{if(!writeable)return;setDecisionNote("");setDecision({kind,id:row.id,status,version:row.updated_at,scope:scopeKey});};
  const addJudgement=useMutation({mutationFn:async()=>{
    await confirmWrite();
    if(!judgement.title.trim()||judgement.title.trim().length>160||!["capex","cash_expense","accrual","prepayment","depreciation","opening_balance","closing_balance","missing_evidence","other"].includes(judgement.type))throw new Error("Enter a valid judgement type and title.");
    const description=reviewNote(judgement.description);
    const result=await supabase.from("accounting_judgements").insert({tenant_id:tenantId!,client_id:clientId,period_id:periodId,judgement_type:judgement.type,title:judgement.title.trim(),description,amount_pence:judgement.amount.trim()?parsePence(judgement.amount):null,created_by_user_id:user!.id,status:"proposed"}).select("id").single();
    if(result.error||!result.data){setUncertain(true);throw new Error("Judgement save was not confirmed. Reconcile before retrying.");}
  },onSuccess:async()=>{await invalidateWorkspace();setShowJudgement(false);setJudgement({type:"capex",title:"",amount:"",description:""});toast.success("Judgement saved for review.");},onError:(error:Error)=>{void invalidateWorkspace();toast.error(error.message);}});
  const updateCheck=useMutation({mutationFn:async({id,status,notes,version}:{id:string;status:string;notes:string;version:string})=>{
    const row=checks.find(check=>check.id===id&&check.updated_at===version);
    if(!checksReady||!row)throw new Error("Confirmation unavailable.");
    const payload=validatedConfirmation(status,notes);
    await confirmWrite();
    const result=await supabase.from("year_end_checks").update({...payload,completed_by_user_id:["complete","not_applicable"].includes(status)?user!.id:null,completed_at:["complete","not_applicable"].includes(status)?new Date().toISOString():null}).eq("tenant_id",tenantId!).eq("client_id",clientId).eq("period_id",periodId).eq("id",row.id).eq("updated_at",row.updated_at).select("id").single();
    if(result.error||!result.data){setUncertain(true);throw new Error("Confirmation save not verified.");}
  },onSuccess:async(_,variables)=>{await invalidateWorkspace();setConfirmationDrafts(current=>{const next={...current};delete next[variables.id];return next;});toast.success("Accountant confirmation recorded.");},onError:(error:Error)=>{void invalidateWorkspace();toast.error(error.message);}});
  const metrics=scoped&&sourcesReady?evidenceReviewMetrics(transactions,documents,matches,{start:selectedPeriod!.period_start,end:selectedPeriod!.period_end}):null;
  const suggestedMatches=sourcesReady?matches.filter(m=>m.status==="suggested").length:"—";
  const openDuplicates=sourcesReady?duplicates.filter(m=>m.status==="open").length:"—";
  const confirmedDocumentIds=metrics?.confirmedDocuments;
  const evidenceCoverage=metrics?.coverage;
  const unexplainedTransactions=metrics?.unexplainedTransactions??"—";
  const confirmations=exactConfirmationCoverage(checks);
  const completedChecks=confirmations.documented;
  const checklistProgress=checks.length?Math.round(completedChecks/checks.length*100):0;
  const queryError=[clientsQ,periodsQ,controlQ,matchesQ,duplicatesQ,judgementsQ,checksQ,documentsQ,transactionsQ].some(q=>q.isError);
  const saving=seedChecks.isPending||saveDecision.isPending||addJudgement.isPending||updateCheck.isPending;
  if(!mayView)return <p role="status">{permissionsLoading?"Checking accounts access…":"Review centre access unavailable."}</p>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-primary">
            <Sparkles className="h-3.5 w-3.5" /> Evidence to accounts
          </div>
          <h1 className="font-serif text-3xl font-semibold tracking-tight md:text-4xl">AI Review Centre</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            One controlled queue for evidence matching, duplicates, accounting judgements and year-end checks. Suggestions require human approval before posting or filing.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          {can("documents","view")&&<Button variant="outline" className="min-h-11 sm:min-h-9" onClick={() => navigate("/documents?client="+encodeURIComponent(clientId))}>
            <FolderOpen className="mr-2 h-4 w-4" /> Documents
          </Button>}
          {can("ledger","view")&&<Button variant="outline" className="min-h-11 sm:min-h-9" onClick={() => navigate("/bank-feeds?client="+encodeURIComponent(clientId))}>
            <Banknote className="mr-2 h-4 w-4" /> Bank feeds
          </Button>}
          <Button className="col-span-2 min-h-11 sm:min-h-9" onClick={() => seedChecks.mutate()} disabled={!writeable || saving}>
            <RefreshCw className={`mr-2 h-4 w-4 ${seedChecks.isPending ? "animate-spin" : ""}`} />
            {seedChecks.isPending ? "Initialising…" : "Initialise checklist"}
          </Button>
        </div>
      </div>

      <Card className="workspace-panel">
        <CardContent className="grid gap-4 pt-6 md:grid-cols-2">
          <div className="space-y-2">
            <Label>Client</Label>
            <Select value={clientId} onValueChange={value=>{const client=clients.find(c=>c.id===value);if(client){selectClient(client.id,client.legal_name);setParams({client:value});}}}>
              <SelectTrigger><SelectValue placeholder="Choose a client" /></SelectTrigger>
              <SelectContent>
                {clients.map((client) => <SelectItem key={client.id} value={client.id}>{client.legal_name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Accounting period</Label>
            <Select value={periodId} onValueChange={setPeriodId} disabled={!selectedClient || saving}>
              <SelectTrigger><SelectValue placeholder={clientId ? "Choose a period" : "Choose a client first"} /></SelectTrigger>
              <SelectContent>
                {periods.map((period) => (
                  <SelectItem key={period.id} value={period.id}>
                    {shortDate(period.period_start)} – {shortDate(period.period_end)} · {period.accounts_standard}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {queryError&&<div role="alert" className="rounded-lg border p-3 text-sm">Some authorised records could not be loaded. Counts or decisions may be unavailable. <Button variant="outline" onClick={()=>void Promise.all([clientsQ.refetch(),...(selectedClient?[periodsQ.refetch()]:[]),...(scoped?[controlQ.refetch(),judgementsQ.refetch(),checksQ.refetch(),...(can("documents","view")?[documentsQ.refetch(),duplicatesQ.refetch()]:[]),...(can("ledger","view")?[transactionsQ.refetch()]:[]),...(can("documents","view")&&can("ledger","view")?[matchesQ.refetch()]:[])]:[])])}>Retry</Button></div>}
      {scoped&&<div className="flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm"><span>Period review state: {controlQ.isSuccess&&!controlQ.isError?controlQ.data?.status??"Not configured":"Unavailable"}</span><Button variant="outline" onClick={()=>navigate("/accounts?"+new URLSearchParams({client:clientId,period:periodId}))}>Open accounts workpapers</Button>{!writeable&&<span className="text-muted-foreground">Read-only until compliance controls are saved and the period is editable.</span>}{uncertain&&<span role="alert">Unconfirmed save: reopen and reconcile.</span>}</div>}
      {!scoped ? (
        <Card className="border-dashed">
          <CardContent className="flex min-h-64 flex-col items-center justify-center text-center">
            <FileSearch className="mb-4 h-10 w-10 text-muted-foreground" />
            <h2 className="font-semibold">Choose a client and accounting period</h2>
            <p className="mt-1 max-w-md text-sm text-muted-foreground">Select an authorised existing period explicitly. Documents remain client-wide; bank activity is restricted to the selected dates.</p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            {[
              { label: "Documents", value: documentsQ.isSuccess&&!documentsQ.isError&&can("documents","view")?documents.length:"—", detail: confirmedDocumentIds==null?"Coverage unavailable":`${confirmedDocumentIds} linked documents in period`, icon: Files },
              { label: "Suggested matches", value: suggestedMatches, detail: "Awaiting review", icon: FileSearch },
              { label: "Possible duplicates", value: openDuplicates, detail: "Require a decision", icon: AlertTriangle },
              { label: "Unexplained bank items", value: unexplainedTransactions, detail: evidenceCoverage==null?"Coverage unavailable":`${evidenceCoverage}% confirmed evidence coverage`, icon: CircleDollarSign },
              { label: "Year-end checks", value: checksReady?`${completedChecks}/${checks.length}`:"—", detail: confirmations.missing.length?`${confirmations.missing.length} required controls missing`:"Visible controls documented: "+checklistProgress+"%", icon: ListChecks },
            ].map((item) => (
              <Card key={item.label} className="workspace-panel">
                <CardContent className="pt-5">
                  <div className="mb-3 flex items-center justify-between">
                    <item.icon className="h-4 w-4 text-primary" />
                    <span className="text-2xl font-bold">{item.value}</span>
                  </div>
                  <p className="text-sm font-medium">{item.label}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{item.detail}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          <p className="text-xs text-muted-foreground">Existing suggestions are retained for manual review. Automatic matching is paused pending a period-safe backend rebuild. Confirmed links are not reconciled bank accounts.{metrics?.unresolvedLinks?` ${metrics.unresolvedLinks} links have unavailable or out-of-period sources.`:""}</p>
          <Tabs key={scopeKey} defaultValue="matches" className="space-y-4">
            <TabsList className="h-auto w-full justify-start gap-1 overflow-x-auto rounded-xl bg-card p-1 shadow-sm sm:w-auto">
              <TabsTrigger value="matches">Evidence matches</TabsTrigger>
              <TabsTrigger value="duplicates">Duplicates</TabsTrigger>
              <TabsTrigger value="adjustments">Adjustments</TabsTrigger>
              <TabsTrigger value="year-end">Year-end checklist</TabsTrigger>
            </TabsList>

            <TabsContent value="matches">
              <Card className="workspace-panel overflow-hidden">
                <CardHeader>
                  <CardTitle>Bank-to-document review</CardTitle>
                  <CardDescription>Suggestions are never posted automatically. Confirm or reject each relationship before relying on it.</CardDescription>
                </CardHeader>
                <CardContent className="overflow-x-auto p-0">
                  {!can("documents","view")||!can("ledger","view")?<p className="p-6 text-sm">Document and ledger permissions required.</p>:matchesQ.isError||documentsQ.isError||transactionsQ.isError?<p role="alert" className="p-6 text-sm">Evidence records unavailable. Retry above.</p>:matchesLoading ? (
                    <div className="space-y-3 p-6">{Array.from({ length: 4 }).map((_, index) => <div key={index} className="h-12 animate-pulse rounded bg-muted" />)}</div>
                  ) : matches.length === 0 ? (
                    <div className="py-14 text-center text-sm text-muted-foreground">No stored candidates visible. Use the document and bank workspaces to review evidence manually.</div>
                  ) : (
                    <Table className="min-w-[900px]">
                      <TableHeader><TableRow><TableHead>Bank transaction</TableHead><TableHead>Document</TableHead><TableHead>Match</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Decision</TableHead></TableRow></TableHeader>
                      <TableBody>
                        {matches.map((match) => {
                          const transaction = transactionMap.get(match.bank_transaction_id);
                          const document = documentMap.get(match.document_id);
                          return (
                            <TableRow key={match.id}>
                              <TableCell>
                                <div className="font-medium">{transaction?.description ?? "Unavailable or out-of-period transaction"}</div>
                                <div className="text-xs text-muted-foreground">{shortDate(transaction?.transaction_date)} · {money(transaction?.amount_pence)}</div>
                              </TableCell>
                              <TableCell><div className="font-medium">{document?.filename ?? "Unavailable document"}</div><div className="text-xs capitalize text-muted-foreground">{document?.document_type?.split("_").join(" ")}</div></TableCell>
                              <TableCell className="min-w-40"><div className="mb-1 flex justify-between text-xs"><span className="capitalize">{match.match_type.split("_").join(" ")}</span><span className="font-semibold">{match.confidence}%</span></div><Progress value={match.confidence} className="h-1.5" /></TableCell>
                              <TableCell><Badge variant={statusBadge(match.status)} className="capitalize">{match.status}</Badge></TableCell>
                              <TableCell className="text-right">
                                {match.status === "suggested" ? <div className="flex justify-end gap-1"><Button size="sm" variant="outline" disabled={!writeable||saving||!sourcesReady||!transaction||!document} onClick={() => openDecision("match",match,"rejected")}><X className="mr-1 h-3.5 w-3.5" /> Reject</Button><Button size="sm" disabled={!writeable||saving||!sourcesReady||!transaction||!document} onClick={() => openDecision("match",match,"confirmed")}><Check className="mr-1 h-3.5 w-3.5" /> Confirm</Button></div> : <span className="text-xs text-muted-foreground">Reviewed</span>}
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="duplicates">
              <Card className="workspace-panel overflow-hidden">
                <CardHeader><CardTitle>Duplicate review</CardTitle><CardDescription>Stored potential duplicates require source review. Confirming a duplicate does not delete a document or reverse a journal.</CardDescription></CardHeader>
                <CardContent className="overflow-x-auto p-0">
                  {!can("documents","view")?<p className="p-6 text-sm">Document permission required.</p>:duplicatesQ.isError||documentsQ.isError?<p role="alert" className="p-6 text-sm">Duplicate evidence unavailable.</p>:duplicatesQ.isLoading?<p className="p-6 text-sm">Loading candidates…</p>:duplicates.length === 0 ? <div className="py-14 text-center text-sm text-muted-foreground">No stored duplicate candidates visible; this is not proof that duplicates are absent.</div> : (
                    <Table className="min-w-[920px]">
                      <TableHeader><TableRow><TableHead>First document</TableHead><TableHead></TableHead><TableHead>Possible duplicate</TableHead><TableHead>Reason</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Decision</TableHead></TableRow></TableHeader>
                      <TableBody>{duplicates.map((candidate) => (
                        <TableRow key={candidate.id}>
                          <TableCell className="font-medium">{documentMap.get(candidate.primary_document_id)?.filename ?? "Document"}</TableCell>
                          <TableCell><ArrowRight className="h-4 w-4 text-muted-foreground" /></TableCell>
                          <TableCell className="font-medium">{documentMap.get(candidate.candidate_document_id)?.filename ?? "Document"}</TableCell>
                          <TableCell><div className="font-medium">{candidate.confidence}% likely</div><div className="text-xs capitalize text-muted-foreground">{candidate.detection_method.split("_").join(" ")}</div></TableCell>
                          <TableCell><Badge variant={statusBadge(candidate.status)} className="capitalize">{candidate.status.split("_").join(" ")}</Badge></TableCell>
                          <TableCell className="text-right">{candidate.status === "open" ? <div className="flex justify-end gap-1"><Button size="sm" variant="outline" disabled={!writeable||saving||!duplicateSourcesReady||!documentMap.has(candidate.primary_document_id)||!documentMap.has(candidate.candidate_document_id)} onClick={() => openDecision("duplicate",candidate,"not_duplicate")}>Keep both</Button><Button size="sm" variant="destructive" disabled={!writeable||saving||!duplicateSourcesReady||!documentMap.has(candidate.primary_document_id)||!documentMap.has(candidate.candidate_document_id)} onClick={() => openDecision("duplicate",candidate,"confirmed_duplicate")}>Mark duplicate</Button></div> : <span className="text-xs text-muted-foreground">Reviewed</span>}</TableCell>
                        </TableRow>
                      ))}</TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="adjustments" className="space-y-4">
              <div className="flex justify-end"><Button disabled={!writeable||saving||!judgementsQ.isSuccess||judgementsQ.isError} onClick={() => setShowJudgement(true)}><Plus className="mr-2 h-4 w-4" /> Add judgement</Button></div>
              <Card className="workspace-panel overflow-hidden">
                <CardHeader><CardTitle>Accounting judgements and year-end adjustments</CardTitle><CardDescription>Record capex, cash expenses, depreciation, accruals, prepayments and opening or closing balance decisions before journal posting.</CardDescription></CardHeader>
                <CardContent className="overflow-x-auto p-0">
                  {judgementsQ.isError?<p role="alert" className="p-6 text-sm">Judgements unavailable.</p>:judgementsQ.isLoading?<p className="p-6 text-sm">Loading judgements…</p>:judgements.length === 0 ? <div className="py-14 text-center text-sm text-muted-foreground">No proposed adjustments or judgements.</div> : (
                    <Table className="min-w-[820px]"><TableHeader><TableRow><TableHead>Type</TableHead><TableHead>Judgement</TableHead><TableHead className="text-right">Amount</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Review</TableHead></TableRow></TableHeader>
                      <TableBody>{judgements.map((item) => <TableRow key={item.id}>
                        <TableCell><Badge variant="outline" className="capitalize">{item.judgement_type.split("_").join(" ")}</Badge></TableCell>
                        <TableCell><div className="font-medium">{item.title}</div>{item.description && <div className="max-w-xl text-xs text-muted-foreground">{item.description}</div>}</TableCell>
                        <TableCell className="text-right font-medium">{item.amount_pence == null ? "—" : money(item.amount_pence)}</TableCell>
                        <TableCell><Badge variant={statusBadge(item.status)} className="capitalize">{item.status}</Badge></TableCell>
                        <TableCell className="text-right">{item.status === "proposed" ? <div className="flex justify-end gap-1"><Button size="sm" variant="outline" disabled={!writeable||saving||!reviewManager||!item.created_by_user_id||item.created_by_user_id===user?.id} onClick={() => openDecision("judgement",item,"rejected")}>Reject</Button><Button size="sm" disabled={!writeable||saving||!reviewManager||!item.created_by_user_id||item.created_by_user_id===user?.id} onClick={() => openDecision("judgement",item,"approved")}>Approve</Button></div> : <span className="text-xs text-muted-foreground">Reviewed</span>}</TableCell>
                      </TableRow>)}</TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="year-end">
              <Card className="workspace-panel">
                <CardHeader><CardTitle>Accounting team confirmations</CardTitle><CardDescription>{selectedClient?.legal_name} · {selectedPeriod?.accounts_standard}. Record the evidence, accountant judgement or outstanding client question before independent review.</CardDescription></CardHeader>
                <CardContent className="space-y-5">
                  {checksError ? <div role="alert">Controls unavailable. <Button variant="outline" onClick={() => void refetchChecks()}>Retry</Button></div> : checksLoading ? <p>Loading confirmation questions…</p> : <>
                  <div><div className="mb-2 flex justify-between text-sm"><span>Documented decisions</span><span className="font-semibold">{completedChecks} / {checks.length}</span></div><Progress value={checklistProgress} /></div>
                  {checks.length === 0 ? <div className="py-10 text-center text-sm text-muted-foreground">Initialise the checklist after saving the period compliance controls.</div> : checks.map(check => {
                    const draft = confirmationDrafts[check.id] ?? { status: check.status, notes: check.notes ?? "", version:check.updated_at };
                    const change = (patch: Partial<typeof draft>) => setConfirmationDrafts(current => ({ ...current, [check.id]: { ...draft, ...patch } }));
                    return <div key={check.id} className="space-y-3 rounded-xl border p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-xs text-muted-foreground">{check.category}</p><h3 className="font-semibold text-sm">{check.title}</h3></div><Badge variant={isDocumentedConfirmation(check) ? "default" : "secondary"}>{isDocumentedConfirmation(check) ? "Documented" : check.status.replace(/_/g, " ")}</Badge></div>
                      <p className="text-sm">{confirmationQuestion(check.check_key, check.title)}</p>
                      <Label htmlFor={`confirmation-${check.id}`}>Evidence reference, response or reason</Label>
                      <Textarea id={`confirmation-${check.id}`} value={draft.notes} rows={3} maxLength={2000} disabled={!writeable || saving} onChange={e => change({ notes: e.target.value })} placeholder="Record source documents, client response, accounting treatment or the outstanding question." />
                      <div className="flex flex-wrap items-center gap-2"><Select value={draft.status} onValueChange={status => change({ status })} disabled={!writeable || saving}><SelectTrigger className="w-full sm:w-44"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="not_started">Not started</SelectItem><SelectItem value="in_progress">In progress</SelectItem><SelectItem value="complete">Complete</SelectItem><SelectItem value="blocked">Awaiting information</SelectItem><SelectItem value="not_applicable">Not applicable</SelectItem></SelectContent></Select><Button variant="outline" disabled={!writeable || saving || !confirmationDrafts[check.id]} onClick={() => updateCheck.mutate({ id: check.id, ...draft })}>Save confirmation</Button></div>
                      {check.completed_at && <p className="text-xs text-muted-foreground">Recorded decision: {check.completed_at.slice(0,10)}</p>}
                    </div>;
                  })}
                  {confirmations.ready && <div className="flex items-center gap-3 rounded-lg border p-4 text-sm"><CheckCircle2 className="h-5 w-5 text-primary" /><span>All visible checklist decisions are documented. This is not independent approval or statutory filing clearance.</span></div>}
                  </>}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </>
      )}

      <Dialog open={!!decision&&writeable} onOpenChange={open=>{if(!open&&!saving)setDecision(null);}}><DialogContent><DialogHeader><DialogTitle>Record {decision?.status.replace(/_/g," ")} decision</DialogTitle></DialogHeader><p className="text-sm">Review the original source in its authorised workspace first. Record the evidence reference and rationale. This decision does not post or file anything.</p><Label htmlFor="candidate-review-note">Evidence and review note</Label><Textarea id="candidate-review-note" maxLength={1000} value={decisionNote} onChange={e=>setDecisionNote(e.target.value)} disabled={saving}/><DialogFooter><Button variant="outline" disabled={saving} onClick={()=>setDecision(null)}>Cancel</Button><Button disabled={!writeable||saving||decisionNote.trim().length<12} onClick={()=>saveDecision.mutate()}>Save decision</Button></DialogFooter></DialogContent></Dialog>
      <Dialog open={showJudgement&&writeable} onOpenChange={open=>{if(!saving)setShowJudgement(open);}}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add accounting judgement</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2"><Label>Type</Label><Select value={judgement.type} onValueChange={(type) => setJudgement((current) => ({ ...current, type }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="capex">Capital expenditure</SelectItem><SelectItem value="cash_expense">Cash expense</SelectItem><SelectItem value="accrual">Accrual</SelectItem><SelectItem value="prepayment">Prepayment</SelectItem><SelectItem value="depreciation">Depreciation</SelectItem><SelectItem value="opening_balance">Opening balance</SelectItem><SelectItem value="closing_balance">Closing balance</SelectItem><SelectItem value="missing_evidence">Missing evidence</SelectItem><SelectItem value="other">Other</SelectItem></SelectContent></Select></div>
            <div className="space-y-2"><Label>Title</Label><Input value={judgement.title} onChange={(event) => setJudgement((current) => ({ ...current, title: event.target.value }))} placeholder="e.g. Laptop purchase treated as computer equipment" /></div>
            <div className="space-y-2"><Label>Amount (£)</Label><Input inputMode="decimal" value={judgement.amount} onChange={(event) => setJudgement((current) => ({ ...current, amount: event.target.value }))} /></div>
            <div className="space-y-2"><Label>Rationale and evidence</Label><Textarea value={judgement.description} onChange={(event) => setJudgement((current) => ({ ...current, description: event.target.value }))} placeholder="Record why this treatment is appropriate and what evidence supports it." /></div>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setShowJudgement(false)}>Cancel</Button><Button onClick={() => addJudgement.mutate()} disabled={!writeable||saving}>{addJudgement.isPending ? "Saving…" : "Add for review"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
