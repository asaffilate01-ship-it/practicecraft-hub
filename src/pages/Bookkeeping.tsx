import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { usePermissions } from "@/hooks/usePermissions";
import { JournalEvidenceReview } from "@/components/bookkeeping/JournalEvidenceReview";
import { accountsWorkspaceLink, buildManualJournal, validAccountingDate, londonAccountingDate } from "@/lib/bookkeepingHandoff";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { WorkspacePageHeader } from "@/components/layout/WorkspacePageHeader";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, BookOpen, Trash2, Camera } from "lucide-react";
import { toast } from "sonner";
import { ReceiptUploader } from "@/components/bookkeeping/ReceiptUploader";
import { AnomalyDetectionPanel } from "@/components/intelligence/AnomalyDetectionPanel";

import { useClientContext } from "@/contexts/ClientContext";

const accountTypes = [
  { value: "asset", label: "Asset" },
  { value: "liability", label: "Liability" },
  { value: "equity", label: "Equity" },
  { value: "income", label: "Income" },
  { value: "expense", label: "Expense" },
];

const accountTypeColors: Record<string, string> = {
  asset: "bg-info text-info-foreground",
  liability: "bg-destructive text-destructive-foreground",
  equity: "bg-secondary text-secondary-foreground",
  income: "bg-success text-success-foreground",
  expense: "bg-warning text-warning-foreground",
};

export default function Bookkeeping() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { tenantId, userKind, can, loading } = usePermissions();
  const allowed = !!user && !!tenantId && !loading && userKind === "staff" && can("ledger", "view");
  const canEdit = allowed && can("ledger", "edit");
  const { selectedClientId, selectedClientName } = useClientContext();
  const [showAddAccount, setShowAddAccount] = useState(false);
  const [showAddJournal, setShowAddJournal] = useState(false);
  const [journalReview, setJournalReview] = useState<{id:string;clientId:string;scope:string}|null>(null);
  const reviewScope = JSON.stringify([tenantId,user?.id,selectedClientId]);
  const [accountForm, setAccountForm] = useState({ code: "", name: "", account_type: "expense" });
  const [journalForm, setJournalForm] = useState({ entry_date: londonAccountingDate(), reference: "", narration: "", client_id: "" });
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>("");
  const [journalLines, setJournalLines] = useState<{ account_id: string; debit: string; credit: string; description: string }[]>([
    { account_id: "", debit: "", credit: "", description: "" },
    { account_id: "", debit: "", credit: "", description: "" },
  ]);

  useEffect(() => {
    setSelectedPeriodId("");
    setJournalReview(null);
    setShowAddJournal(false);
    setJournalForm({ entry_date: londonAccountingDate(), reference: "", narration: "", client_id: selectedClientId ?? "" });
    setJournalLines([{account_id:"", debit:"",credit:"",description:""},{account_id:"",debit:"",credit:"",description:""}]);
  }, [tenantId, user?.id, selectedClientId]);
  const { data: accounts = [], isLoading: loadingAccounts, isError: accountsError, refetch: refetchAccounts } = useQuery({
    queryKey: ["chart_of_accounts", tenantId, user?.id, allowed],
    queryFn: async () => {
      const { data, error } = await supabase.from("chart_of_accounts").select("*").eq("tenant_id", tenantId!).order("code");
      if (error) throw error;
      return data;
    },
    enabled: allowed,
  });

  const { data: journals = [], isLoading: loadingJournals, isError: journalsError, refetch: refetchJournals } = useQuery({
    queryKey: ["journal_entries", tenantId, user?.id, selectedClientId, allowed],
    queryFn: async () => {
      let q = supabase.from("journal_entries").select("id, entry_date, reference, narration, client_id, is_posted, clients(legal_name)").eq("tenant_id", tenantId!);
      if (selectedClientId) q = q.eq("client_id", selectedClientId);
      const { data, error } = await q.order("entry_date", { ascending: false }).limit(100);
      if (error) throw error;
      return data;
    },
    enabled: allowed,
  });

  const { data: clients = [], isSuccess: clientsReady, isError: clientsError } = useQuery({
    queryKey: ["bookkeeping-client-options", tenantId, user?.id, selectedClientId, allowed],
    queryFn: async () => {
      let q = supabase.from("clients").select("id, legal_name").eq("tenant_id", tenantId!);
      if (selectedClientId) q = q.eq("id", selectedClientId);
      const { data, error } = await q.order("legal_name");
      if (error) throw error;
      return data;
    },
    enabled: allowed,
  });

  // Periods for selected client (for standalone TB entry)
  const { data: clientPeriods = [], isError: periodsError, isLoading: periodsLoading, refetch: refetchPeriods } = useQuery({
    queryKey: ["client-periods-tb", tenantId, user?.id, selectedClientId, allowed],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accounts_periods")
        .select("id, period_start, period_end, status")
        .eq("tenant_id", tenantId!)
        .eq("client_id", selectedClientId!)
        .order("period_end", { ascending: false });
      if (error) throw error;
      return data;
    },
    enabled: allowed && !!selectedClientId && can("accounts", "view"),
  });

  const addAccount = useMutation({
    mutationFn: async () => {
      if (!canEdit || !tenantId || !accountForm.code.trim() || !accountForm.name.trim() || !accountTypes.some(t => t.value === accountForm.account_type)) throw new Error("Authorised account code, name and classification required");
      const { error } = await supabase.from("chart_of_accounts").insert({
        tenant_id: tenantId,
        code: accountForm.code.trim(),
        name: accountForm.name.trim(),
        account_type: accountForm.account_type,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["chart_of_accounts"] });
      setShowAddAccount(false);
      setAccountForm({ code: "", name: "", account_type: "expense" });
      toast.success("Account added");
    },
    onError: (e: any) => toast.error(e.message),
  });

  const addJournal = useMutation({
    mutationFn: async () => {
      if (!canEdit || !tenantId || !user || accountsError || !clientsReady || clientsError || !clients.some(c => c.id === journalForm.client_id) || (selectedClientId && journalForm.client_id !== selectedClientId)) throw new Error("Choose an authorised client and accounts");
      const date = journalForm.entry_date;
      if (!validAccountingDate(date)) throw new Error("Enter a valid journal date");
      const lines = buildManualJournal(journalLines, new Set(accounts.filter(a => a.is_active).map(a => a.id)));
      const identity = await supabase.auth.getUser();
      if (identity.error || identity.data.user?.id !== user.id) throw new Error("Your session has changed");
      const { data: entry, error: entryError } = await supabase.from("journal_entries").insert({
        tenant_id: tenantId, entry_date: date, reference: journalForm.reference.trim() || crypto.randomUUID(), narration: journalForm.narration.trim() || null,
        client_id: journalForm.client_id, created_by: user.id, is_posted: false,
      }).select("id").single();
      if (entryError) throw new Error("Journal header could not be confirmed. Check the journal list before retrying.");
      const { error: linesError } = await supabase.from("journal_lines").insert(lines.map(l => ({ ...l, journal_entry_id: entry.id })));
      if (linesError) throw new Error("Draft header exists but lines were not confirmed. Inspect it before retrying; no entry was posted.");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["journal_entries"] });
      setShowAddJournal(false);
      setJournalForm({ entry_date: londonAccountingDate(), reference: "", narration: "", client_id: "" });
      setJournalLines([{ account_id: "", debit: "", credit: "", description: "" }, { account_id: "", debit: "", credit: "", description: "" }]);
      toast.success("Balanced journal draft created; not posted");
    },
    onError: (e: any) => { void queryClient.invalidateQueries({ queryKey: ["journal_entries"] }); toast.error(e.message); },
  });

  const addJournalLine = () => setJournalLines([...journalLines, { account_id: "", debit: "", credit: "", description: "" }]);
  const removeJournalLine = (i: number) => setJournalLines(journalLines.filter((_, idx) => idx !== i));
  const updateJournalLine = (i: number, field: string, value: string) => {
    const updated = [...journalLines];
    (updated[i] as any)[field] = value;
    setJournalLines(updated);
  };

  if (!allowed) return <Card><CardContent className="p-6" role="status">{loading ? "Checking bookkeeping access…" : "Bookkeeping access unavailable."}</CardContent></Card>;
  const period = !periodsError ? clientPeriods.find(p => p.id === selectedPeriodId) : undefined;
  return (
    <div className="space-y-6">
      <WorkspacePageHeader eyebrow="Records and ledgers" title="Bookkeeping" description="Double-entry ledger, chart of accounts, journals, evidence capture and trial balance." />

      <Card className="workspace-panel"><CardContent className="space-y-3 p-4"><div><h2 className="font-semibold">Daily bookkeeping workspace</h2><p className="text-sm text-muted-foreground">{selectedClientId ? `Client: ${selectedClientName || "Selected client"}` : "Select a client for receipt intake, bank imports and accounts handoff."}</p></div><div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{[
        {to:"/receipt-reviews",label:"Receipt review",module:"ledger"}, {to:"/bank-feeds",label:"Bank reconciliation",module:"ledger"}, {to:"/invoice-entry",label:"Quick invoice entry",module:"ledger"}, {to:selectedClientId ? accountsWorkspaceLink(selectedClientId) : "/accounts",label:"Accounts production",module:"accounts"}
      ].filter(item=>can(item.module,"view")).map(item=><Button key={item.to} asChild variant="outline" className="min-h-11"><Link to={item.to}>{item.label}</Link></Button>)}</div></CardContent></Card>
      <Tabs defaultValue="journals">
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="accounts">Chart of Accounts</TabsTrigger>
          <TabsTrigger value="journals">Journal Entries</TabsTrigger>
          <TabsTrigger value="trial-balance">Trial Balance</TabsTrigger>
          <TabsTrigger value="receipts" className="gap-1"><Camera className="w-3.5 h-3.5" /> Receipts & Import</TabsTrigger>
        </TabsList>

        {/* Chart of Accounts */}
        <TabsContent value="accounts" className="mt-4 space-y-4">
          <div className="flex justify-end">
            <Button className="gap-2" disabled={!canEdit} onClick={() => setShowAddAccount(true)}>
              <Plus className="w-4 h-4" /> Add Account
            </Button>
          </div>
          <Card>
            <CardContent className="pt-6">
              {accountsError ? <div role="alert">Accounts unavailable. <Button variant="outline" onClick={() => void refetchAccounts()}>Retry</Button></div> : loadingAccounts ? (
                <p className="text-center text-muted-foreground py-8">Loading...</p>
              ) : accounts.length === 0 ? (
                <p className="text-center text-muted-foreground py-8">No accounts yet. Add your first account to get started.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Code</TableHead>
                      <TableHead>Name</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead className="w-10"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {accounts.map((a: any) => (
                      <TableRow key={a.id}>
                        <TableCell className="font-mono text-sm">{a.code}</TableCell>
                        <TableCell className="font-medium">{a.name}</TableCell>
                        <TableCell><Badge className={accountTypeColors[a.account_type] || "bg-secondary text-secondary-foreground"}>{a.account_type}</Badge></TableCell>
                        <TableCell>
                          <span className="text-xs text-muted-foreground">{a.is_active ? "Active" : "Inactive"}</span>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Journal Entries */}
        <TabsContent value="journals" className="mt-4 space-y-4">
          <div className="flex justify-end">
            <Button className="gap-2" disabled={!canEdit || accountsError || !selectedClientId} onClick={() => { setJournalForm(form => ({ ...form, client_id: selectedClientId! })); setShowAddJournal(true); }}>
              <Plus className="w-4 h-4" /> New Journal Entry
            </Button>
          </div>
          {journalReview?.scope===reviewScope&&!journalsError&&journals.some(j=>j.id===journalReview.id&&j.client_id===journalReview.clientId)&&<JournalEvidenceReview key={reviewScope+":"+journalReview.id} journalId={journalReview.id} clientId={journalReview.clientId} onClose={()=>setJournalReview(null)}/>}
          <p className="text-xs text-muted-foreground">Latest 100 visible journal headers. Open evidence review to check the retrieved lines and recorded posting status. General journal posting is unavailable until the transactional approval procedure is verified; receipts and bank transactions use their own review workflows.</p>
          <Card>
            <CardContent className="pt-6">
              {journalsError ? <div role="alert">Journal history unavailable. <Button variant="outline" onClick={() => void refetchJournals()}>Retry</Button></div> : loadingJournals ? (
                <p className="text-center text-muted-foreground py-8">Loading...</p>
              ) : journals.length === 0 ? (
                <p className="text-center text-muted-foreground py-8">No journal entries yet.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Reference</TableHead>
                      <TableHead>Narration</TableHead>
                      <TableHead>Client</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="w-10"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {journals.map((j: any) => (
                      <TableRow key={j.id}>
                        <TableCell className="text-sm">{new Date(j.entry_date).toLocaleDateString("en-GB")}</TableCell>
                        <TableCell className="font-mono text-sm">{j.reference || "—"}</TableCell>
                        <TableCell className="text-sm">{j.narration || "—"}</TableCell>
                        <TableCell className="text-sm">{j.clients?.legal_name || "—"}</TableCell>
                        <TableCell>
                          {j.is_posted ? (
                            <Badge variant="outline">Recorded posted</Badge>
                          ) : (
                            <Badge variant="outline">Draft · review lines</Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          {j.client_id ? <Button variant="outline" size="sm" className="min-h-11" aria-label={"Review journal " + (j.reference || j.id)} onClick={()=>setJournalReview({id:j.id,clientId:j.client_id,scope:reviewScope})}>Review lines</Button> : <span className="text-xs text-muted-foreground">Client scope required</span>}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Trial Balance — Manual Entry (IRIS / Taxfiler style) */}
        <TabsContent value="trial-balance" className="mt-4 space-y-4">
          <Card><CardHeader><CardTitle className="text-base">Trial balance handoff</CardTitle><CardDescription>One accounting period, one controlled trial balance. The accounts workspace preserves saved rows and handles comparatives and review.</CardDescription></CardHeader>
            <CardContent className="space-y-3">
              {!selectedClientId ? <p>Select a client from the workspace selector.</p> : !can("accounts","view") ? <p>Ask an authorised accountant to open the trial balance.</p> : periodsError ? <div role="alert">Accounting periods unavailable. <Button variant="outline" onClick={() => void refetchPeriods()}>Retry</Button></div> : periodsLoading ? <p role="status">Loading accounting periods…</p> : <>
                <Label>Accounting period</Label><Select value={selectedPeriodId} onValueChange={setSelectedPeriodId}><SelectTrigger className="w-full sm:max-w-md"><SelectValue placeholder="Choose an accounting period" /></SelectTrigger><SelectContent>{clientPeriods.map(p => <SelectItem key={p.id} value={p.id}>{p.period_start} – {p.period_end} · {p.status}</SelectItem>)}</SelectContent></Select>
                {period ? <Button asChild className="min-h-11"><Link to={accountsWorkspaceLink(selectedClientId, period.id, "tb")}>Open trial balance workpaper</Link></Button> : <Button asChild variant="outline"><Link to={accountsWorkspaceLink(selectedClientId)}>View or create accounting periods</Link></Button>}
              </>}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Receipts & Import */}
        <TabsContent value="receipts" className="mt-4 space-y-4">
          {selectedClientId && tenantId ? (
            <ReceiptUploader
              clientId={selectedClientId}
              accounts={accounts.map((a: any) => ({ id: a.id, code: a.code, name: a.name, account_type: a.account_type }))}
              tenantId={tenantId!}
            />
          ) : (
            <Card>
              <CardContent className="py-12 text-center text-muted-foreground">
                <Camera className="w-8 h-8 mx-auto mb-2 opacity-40" />
                <p className="text-sm font-medium">Select a client from the top bar to scan receipts</p>
                <p className="text-xs mt-1">Extract supplier, amounts and VAT from images for authorised human review before posting.</p>
              </CardContent>
            </Card>
          )}

          <Card><CardHeader><CardTitle className="text-base">Bank statement import</CardTitle><CardDescription>Use the bank-feed workspace to select a verified manual account, validate statement rows and avoid repeated imports.</CardDescription></CardHeader><CardContent><Button asChild variant="outline"><Link to="/bank-feeds">Open bank feeds &amp; CSV import</Link></Button></CardContent></Card>
        </TabsContent>
      </Tabs>

      {/* Add Account Dialog */}
      <Dialog open={showAddAccount} onOpenChange={setShowAddAccount}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add Account</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Account Code *</Label>
                <Input value={accountForm.code} onChange={(e) => setAccountForm({ ...accountForm, code: e.target.value })} placeholder="1000" />
              </div>
              <div className="space-y-2">
                <Label>Type</Label>
                <Select value={accountForm.account_type} onValueChange={(v) => setAccountForm({ ...accountForm, account_type: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {accountTypes.map(t => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label>Account Name *</Label>
              <Input value={accountForm.name} onChange={(e) => setAccountForm({ ...accountForm, name: e.target.value })} placeholder="Cash at Bank" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddAccount(false)}>Cancel</Button>
            <Button onClick={() => addAccount.mutate()} disabled={!canEdit || !accountForm.code.trim() || !accountForm.name.trim() || addAccount.isPending}>
              {addAccount.isPending ? "Adding..." : "Add Account"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Journal Entry Dialog */}
      <Dialog open={showAddJournal} onOpenChange={setShowAddJournal}>
        <DialogContent className="max-w-2xl max-h-[90dvh] overflow-y-auto">
          <DialogHeader><DialogTitle>New Journal Entry</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label>Date *</Label>
                <Input type="date" value={journalForm.entry_date} onChange={(e) => setJournalForm({ ...journalForm, entry_date: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label>Reference</Label>
                <Input value={journalForm.reference} onChange={(e) => setJournalForm({ ...journalForm, reference: e.target.value })} placeholder="JNL-001" />
              </div>
              <div className="space-y-2">
                <Label>Client</Label>
                <Select value={journalForm.client_id} onValueChange={(v) => setJournalForm({ ...journalForm, client_id: v })}>
                  <SelectTrigger><SelectValue placeholder="Required client" /></SelectTrigger>
                  <SelectContent>
                    {clients.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.legal_name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label>Narration</Label>
              <Input value={journalForm.narration} onChange={(e) => setJournalForm({ ...journalForm, narration: e.target.value })} placeholder="Purchase of equipment" />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Lines</Label>
                <Button variant="ghost" size="sm" onClick={addJournalLine}><Plus className="w-3.5 h-3.5 mr-1" /> Add Line</Button>
              </div>
              <div className="border rounded-lg overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Account</TableHead>
                      <TableHead className="w-28">Debit (£)</TableHead>
                      <TableHead className="w-28">Credit (£)</TableHead>
                      <TableHead className="w-10"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {journalLines.map((line, i) => (
                      <TableRow key={i}>
                        <TableCell>
                          <Select value={line.account_id} onValueChange={(v) => updateJournalLine(i, "account_id", v)}>
                            <SelectTrigger className="h-8"><SelectValue placeholder="Select account" /></SelectTrigger>
                            <SelectContent>
                              {accounts.map((a: any) => <SelectItem key={a.id} value={a.id}>{a.code} - {a.name}</SelectItem>)}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell>
                          <Input className="h-8 font-mono" value={line.debit} onChange={(e) => updateJournalLine(i, "debit", e.target.value)} placeholder="0.00" />
                        </TableCell>
                        <TableCell>
                          <Input className="h-8 font-mono" value={line.credit} onChange={(e) => updateJournalLine(i, "credit", e.target.value)} placeholder="0.00" />
                        </TableCell>
                        <TableCell>
                          {journalLines.length > 2 && (
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => removeJournalLine(i)}>
                              <Trash2 className="w-3 h-3" />
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                    <TableRow className="bg-muted/50">
                      <TableCell className="font-medium text-right">Totals:</TableCell>
                      <TableCell className="font-mono font-medium">{journalLines.reduce((s, l) => s + (parseFloat(l.debit) || 0), 0).toFixed(2)}</TableCell>
                      <TableCell className="font-mono font-medium">{journalLines.reduce((s, l) => s + (parseFloat(l.credit) || 0), 0).toFixed(2)}</TableCell>
                      <TableCell></TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddJournal(false)}>Cancel</Button>
            <Button onClick={() => addJournal.mutate()} disabled={!canEdit || addJournal.isPending}>
              {addJournal.isPending ? "Saving..." : "Create Entry"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* AI Anomaly Detection */}
      <AnomalyDetectionPanel />
    </div>
  );
}
