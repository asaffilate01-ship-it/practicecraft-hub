import { useState } from "react";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { usePermissions } from "@/hooks/usePermissions";
import { buildQuickEntry } from "@/lib/quickEntry";
import { useAuth } from "@/contexts/AuthContext";
import { useClientContext } from "@/contexts/ClientContext";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Plus, FileText, ShoppingCart, Wallet } from "lucide-react";
import { toast } from "sonner";

type InvoiceType = "purchase" | "sales" | "petty_cash";

export default function InvoiceEntry() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { tenantId, can, loading, userKind } = usePermissions();
  const canView = !!user && !!tenantId && !loading && userKind === "staff" && can("ledger", "view");
  const canEdit = canView && can("ledger", "edit");
  const { selectedClientId } = useClientContext();
  const [activeTab, setActiveTab] = useState<InvoiceType>("purchase");
  const [showForm, setShowForm] = useState(false);

  const [form, setForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    supplier_or_customer: "",
    reference: "",
    description: "",
    net_amount: "",
    vat_amount: "",
    account_id: "",
    bank_account_id: "",
  });

  const { data: accounts = [] } = useQuery({
    queryKey: ["quick-entry-accounts", tenantId, user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("chart_of_accounts").select("id, code, name, account_type").eq("tenant_id", tenantId!).eq("is_active", true).order("code");
      if (error) throw error;
      return data;
    },
    enabled: canView,
  });

  const { data: recentJournals = [], isLoading, isError } = useQuery({
    queryKey: ["recent-invoices", tenantId, user?.id, selectedClientId, activeTab],
    queryFn: async () => {
      const prefix = activeTab === "purchase" ? "PI-" : activeTab === "sales" ? "SI-" : "PC-";
      let q = supabase
        .from("journal_entries")
        .select("id, entry_date, reference, narration, is_posted, created_at")
        .eq("tenant_id", tenantId!)
        .like("reference", `${prefix}%`)
        .order("entry_date", { ascending: false })
        .limit(30);
      if (selectedClientId) q = q.eq("client_id", selectedClientId);
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
    enabled: !!tenantId,
  });

  const postMutation = useMutation({
    mutationFn: async () => {
      if (!canEdit || !tenantId || !selectedClientId || !user) throw new Error("Authorised client and ledger editing permission required");
      const lines = buildQuickEntry(activeTab, form, accounts);
      const { data: client, error: clientError } = await supabase.from("clients").select("id").eq("tenant_id", tenantId).eq("id", selectedClientId).single();
      if (clientError || !client) throw new Error("Selected client is not available in this practice");
      const prefix = activeTab === "purchase" ? "PI" : activeTab === "sales" ? "SI" : "PC";
      const ref = `${prefix}-${crypto.randomUUID()}`;
      // Until a transactional posting RPC is available, only save unposted drafts.
      const { data: journal, error: jErr } = await supabase.from("journal_entries").insert({
        tenant_id: tenantId, client_id: selectedClientId, entry_date: form.date,
        reference: ref, narration: [form.supplier_or_customer.trim(), form.reference.trim(), form.description.trim()].filter(Boolean).join(" · "),
        is_posted: false, created_by: user.id,
      }).select("id").single();
      if (jErr) throw jErr;
      const { error: lErr } = await supabase.from("journal_lines").insert(lines.map(line => ({ ...line, journal_entry_id: journal.id })));
      if (lErr) throw new Error("Draft header saved but lines could not be confirmed. Check the ledger before retrying; nothing was marked posted.");

    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["recent-invoices"] });
      queryClient.invalidateQueries({ queryKey: ["journal_entries"] });
      setShowForm(false);
      setForm({ date: new Date().toISOString().slice(0, 10), supplier_or_customer: "", reference: "", description: "", net_amount: "", vat_amount: "", account_id: "", bank_account_id: "" });
      toast.success("Balanced entry saved as an unposted draft");
    },
    onError: (e: Error) => { void queryClient.invalidateQueries({ queryKey: ["recent-invoices"] }); void queryClient.invalidateQueries({ queryKey: ["journal_entries"] }); toast.error(e.message); },
  });

  const expenseAccounts = accounts.filter(a => a.account_type === "expense");
  const incomeAccounts = accounts.filter(a => a.account_type === "income");
  const bankAccounts = accounts.filter(a => a.code.startsWith("10"));

  const tabConfig = {
    purchase: { icon: ShoppingCart, label: "Purchase Invoices", entityLabel: "Supplier", accounts: expenseAccounts },
    sales: { icon: FileText, label: "Sales Invoices", entityLabel: "Customer", accounts: incomeAccounts },
    petty_cash: { icon: Wallet, label: "Petty Cash", entityLabel: "Payee", accounts: expenseAccounts },
  };

  const cfg = tabConfig[activeTab];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Quick Entry</h1>
          <p className="text-sm text-muted-foreground">Prepare balanced invoice and petty cash drafts. Posting requires a separate controlled workflow.</p>
        </div>
        <Button className="gap-2" onClick={() => setShowForm(true)} disabled={!selectedClientId || !canEdit || postMutation.isPending}>
          <Plus className="w-4 h-4" /> New Entry
        </Button>
      </div>

      {!selectedClientId && (
        <Card><CardContent className="py-8 text-center text-muted-foreground">Select a client to begin</CardContent></Card>
      )}

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as InvoiceType)}>
        <TabsList>
          <TabsTrigger value="purchase" className="gap-1"><ShoppingCart className="w-3.5 h-3.5" /> Purchase</TabsTrigger>
          <TabsTrigger value="sales" className="gap-1"><FileText className="w-3.5 h-3.5" /> Sales</TabsTrigger>
          <TabsTrigger value="petty_cash" className="gap-1"><Wallet className="w-3.5 h-3.5" /> Petty Cash</TabsTrigger>
        </TabsList>

        <TabsContent value={activeTab} className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{cfg.label}</CardTitle>
              <CardDescription>Recent draft and posted ledger entries</CardDescription>
            </CardHeader>
            <CardContent>
              {isError ? <p role="alert" className="py-8 text-sm text-destructive">Entries unavailable. Retry before creating a duplicate.</p> : isLoading ? (
                <p className="text-center text-muted-foreground py-8">Loading…</p>
              ) : recentJournals.length === 0 ? (
                <p className="text-center text-muted-foreground py-8">No entries yet</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Reference</TableHead>
                      <TableHead>Description</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {recentJournals.map((j: any) => (
                      <TableRow key={j.id}>
                        <TableCell className="text-sm">{new Date(j.entry_date).toLocaleDateString("en-GB")}</TableCell>
                        <TableCell className="font-mono text-xs">{j.reference}</TableCell>
                        <TableCell className="text-sm">{j.narration}</TableCell>
                        <TableCell><Badge variant={j.is_posted ? "default" : "secondary"}>{j.is_posted ? "Posted" : "Draft"}</Badge></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={showForm} onOpenChange={open => { if (!postMutation.isPending) setShowForm(open); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <cfg.icon className="w-4 h-4" /> New {cfg.label.replace(/s$/, "")}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Date *</Label>
                <Input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label>Reference</Label>
                <Input value={form.reference} onChange={e => setForm({ ...form, reference: e.target.value })} placeholder="INV-001" />
              </div>
            </div>
            <div className="space-y-2">
              <Label>{cfg.entityLabel} *</Label>
              <Input value={form.supplier_or_customer} onChange={e => setForm({ ...form, supplier_or_customer: e.target.value })} placeholder={`${cfg.entityLabel} name`} />
            </div>
            <div className="space-y-2">
              <Label>Description</Label>
              <Textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="Brief description" rows={2} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Net Amount (£) *</Label>
                <Input type="number" step="0.01" value={form.net_amount} onChange={e => setForm({ ...form, net_amount: e.target.value })} placeholder="100.00" />
              </div>
              <div className="space-y-2">
                <Label>VAT (£)</Label>
                <Input type="number" step="0.01" value={form.vat_amount} onChange={e => setForm({ ...form, vat_amount: e.target.value })} placeholder="20.00" />
              </div>
            </div>
            <div className="space-y-2">
              <Label>{activeTab === "sales" ? "Income" : "Expense"} Account *</Label>
              <Select value={form.account_id} onValueChange={v => setForm({ ...form, account_id: v })}>
                <SelectTrigger><SelectValue placeholder="Select account" /></SelectTrigger>
                <SelectContent>
                  {cfg.accounts.map(a => <SelectItem key={a.id} value={a.id}>{a.code} - {a.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {activeTab === "petty_cash" && (
              <div className="space-y-2">
                <Label>Paid From (Bank)</Label>
                <Select value={form.bank_account_id} onValueChange={v => setForm({ ...form, bank_account_id: v })}>
                  <SelectTrigger><SelectValue placeholder="Select bank" /></SelectTrigger>
                  <SelectContent>
                    {bankAccounts.map(a => <SelectItem key={a.id} value={a.id}>{a.code} - {a.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={postMutation.isPending} onClick={() => setShowForm(false)}>Cancel</Button>
            <Button onClick={() => postMutation.mutate()} disabled={!canEdit || !selectedClientId || !form.supplier_or_customer || !form.net_amount || !form.account_id || postMutation.isPending}>
              {postMutation.isPending ? "Saving…" : "Save draft"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
