import { useState, useRef, useCallback, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { usePermissions } from "@/hooks/usePermissions";
import { validateTrialBalance, statementTotals } from "@/lib/accountsDraftMath";
import { isCutoffRow } from "@/lib/cutoffWorkpapers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Plus, Trash2, Upload, Download, AlertTriangle, CheckCircle2, Database, RotateCcw, Search } from "lucide-react";
import { toast } from "sonner";

export type TBEntry = {
  id?: string;
  account_code: string;
  account_name: string;
  account_type: string;
  debit_pence: number;
  credit_pence: number;
  adjustment_debit_pence: number;
  adjustment_credit_pence: number;
  adjustment_notes: string;
  sort_order: number;
  comparative_debit_pence: number;
  comparative_credit_pence: number;
};

const ACCOUNT_TYPES = ["asset", "liability", "equity", "income", "expense"] as const;

const DEFAULT_LTD_TB: TBEntry[] = [
  { account_code: "1000", account_name: "Bank - Current Account", account_type: "asset", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 10, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "1100", account_name: "Accounts Receivable (Debtors)", account_type: "asset", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 20, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "1200", account_name: "Prepayments", account_type: "asset", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 30, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "1400", account_name: "Fixed Assets - Cost", account_type: "asset", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 40, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "1401", account_name: "Fixed Assets - Accum Depreciation", account_type: "asset", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 41, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "2000", account_name: "Accounts Payable (Creditors)", account_type: "liability", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 100, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "2100", account_name: "Accruals", account_type: "liability", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 110, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "2200", account_name: "PAYE/NIC Control", account_type: "liability", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 120, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "2300", account_name: "Corporation Tax Provision", account_type: "liability", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 130, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "2400", account_name: "Director Loan Account", account_type: "liability", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 140, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "3000", account_name: "Share Capital", account_type: "equity", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 200, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "3100", account_name: "Retained Earnings", account_type: "equity", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 210, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "4000", account_name: "Sales / Turnover", account_type: "income", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 300, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "4100", account_name: "Other Income", account_type: "income", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 310, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "5000", account_name: "Cost of Sales", account_type: "expense", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 400, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "6000", account_name: "Staff Wages", account_type: "expense", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 500, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "6001", account_name: "Employer NIC", account_type: "expense", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 501, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "6100", account_name: "Rent", account_type: "expense", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 510, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "6200", account_name: "Utilities", account_type: "expense", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 520, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "6500", account_name: "Professional Fees", account_type: "expense", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 550, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "6600", account_name: "Travel & Subsistence", account_type: "expense", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 560, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "6900", account_name: "Depreciation", account_type: "expense", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 590, comparative_debit_pence: 0, comparative_credit_pence: 0 },
];

const DEFAULT_SOLE_TRADER_TB: TBEntry[] = [
  { account_code: "1000", account_name: "Bank", account_type: "asset", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 10, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "1100", account_name: "Debtors", account_type: "asset", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 20, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "2000", account_name: "Creditors", account_type: "liability", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 100, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "3000", account_name: "Owner Capital / Drawings", account_type: "equity", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 200, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "4000", account_name: "Sales / Turnover", account_type: "income", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 300, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "5000", account_name: "Cost of Sales", account_type: "expense", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 400, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "6000", account_name: "Motor / Travel", account_type: "expense", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 500, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "6100", account_name: "Phone / Internet", account_type: "expense", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 510, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "6200", account_name: "Rent / Use of Home", account_type: "expense", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 520, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "6300", account_name: "Professional Fees", account_type: "expense", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 530, comparative_debit_pence: 0, comparative_credit_pence: 0 },
  { account_code: "6400", account_name: "Advertising", account_type: "expense", debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "", sort_order: 540, comparative_debit_pence: 0, comparative_credit_pence: 0 },
];

const penceToStr = (v: number) => (v / 100).toFixed(2);
const strToPence = (s: string) => Math.round(parseFloat(s || "0") * 100);

type Props = {
  entries: TBEntry[];
  onChange: (entries: TBEntry[]) => void;
  entityType: string;
  showAdjustments?: boolean;
  clientId?: string;
  periodId?: string;
  showComparatives?: boolean;
};

// Account search component for autocomplete from CoA
function AccountCodeCell({ value, onChange, onSelectAccount, accounts }: {
  value: string;
  onChange: (v: string) => void;
  onSelectAccount: (acc: { code: string; name: string; account_type: string }) => void;
  accounts: { code: string; name: string; account_type: string }[];
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState(value);

  useEffect(() => { setSearch(value); }, [value]);

  const filtered = accounts.filter(a =>
    a.code.toLowerCase().includes(search.toLowerCase()) ||
    a.name.toLowerCase().includes(search.toLowerCase())
  ).slice(0, 10);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Input
          className="h-8 text-xs font-mono"
          value={search}
          onChange={(e) => { setSearch(e.target.value); onChange(e.target.value); setOpen(true); }}
          onFocus={() => { if (accounts.length > 0) setOpen(true); }}
          placeholder="Code"
        />
      </PopoverTrigger>
      {filtered.length > 0 && (
        <PopoverContent className="w-72 p-0" align="start" onOpenAutoFocus={(e) => e.preventDefault()}>
          <Command>
            <CommandList>
              <CommandGroup>
                {filtered.map(a => (
                  <CommandItem
                    key={a.code}
                    value={`${a.code} ${a.name}`}
                    onSelect={() => {
                      onSelectAccount(a);
                      setSearch(a.code);
                      setOpen(false);
                    }}
                    className="text-xs"
                  >
                    <span className="font-mono mr-2">{a.code}</span>
                    <span className="text-muted-foreground">{a.name}</span>
                    <Badge variant="outline" className="ml-auto text-[10px] capitalize">{a.account_type}</Badge>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      )}
    </Popover>
  );
}

export function TrialBalanceStep({ entries, onChange, entityType, showAdjustments = false, clientId, periodId, showComparatives: initialShowComp = false }: Props) {
  const [showAdj, setShowAdj] = useState(showAdjustments);
  const [showComp, setShowComp] = useState(initialShowComp);
  const [showBfDialog, setShowBfDialog] = useState(false);
  const { user } = useAuth();
  const { tenantId, can, userKind, loading } = usePermissions();
  const mayPrepare = !!user && !!tenantId && !loading && userKind === "staff" && can("accounts", "prepare");
  const [importing, setImporting] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);

  const currentPeriod = useQuery({
    queryKey: ["tb-current-period", tenantId, user?.id, clientId, periodId],
    enabled: mayPrepare && !!clientId && !!periodId,
    queryFn: async () => {
      const { data, error } = await supabase.from("accounts_periods").select("id, period_start, period_end").eq("tenant_id", tenantId!).eq("client_id", clientId!).eq("id", periodId!).single();
      if (error) throw error;
      return data;
    },
  });
  const scopedPeriod = currentPeriod.isSuccess && !currentPeriod.isError ? currentPeriod.data : undefined;

  // Load CoA for account search/autocomplete
  const { data: coaAccounts = [] } = useQuery({
    queryKey: ["coa-for-tb", tenantId, user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("chart_of_accounts")
        .select("code, name, account_type")
        .eq("tenant_id", tenantId!)
        .eq("is_active", true)
        .order("code");
      if (error) throw error;
      return data || [];
    },
    enabled: mayPrepare,
  });

  const { data: priorPeriods = [] } = useQuery({
    queryKey: ["prior-periods", clientId, periodId, tenantId, user?.id, scopedPeriod?.period_start],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accounts_periods")
        .select("id, period_start, period_end, status")
        .eq("tenant_id", tenantId!)
        .eq("client_id", clientId!)
        .lt("period_end", scopedPeriod!.period_start)
        .neq("id", periodId!)
        .order("period_end", { ascending: false })
        .limit(10);
      if (error) throw error;
      return data;
    },
    enabled: mayPrepare && !!clientId && !!scopedPeriod,
  });

  // Keyboard navigation: Tab/Enter moves to next cell, Shift+Tab goes back
  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>, rowIdx: number, colIdx: number) => {
    if (e.key === "Enter" || (e.key === "Tab" && !e.shiftKey)) {
      e.preventDefault();
      const grid = gridRef.current;
      if (!grid) return;
      const inputs = grid.querySelectorAll<HTMLInputElement>("input[data-tb-cell]");
      const currentKey = `${rowIdx}-${colIdx}`;
      const inputArr = Array.from(inputs);
      const currentIdx = inputArr.findIndex(el => el.dataset.tbCell === currentKey);
      if (currentIdx >= 0 && currentIdx < inputArr.length - 1) {
        inputArr[currentIdx + 1].focus();
        inputArr[currentIdx + 1].select();
      } else if (e.key === "Enter") {
        // Add new row on Enter at last cell
        addRow();
        setTimeout(() => {
          const newInputs = gridRef.current?.querySelectorAll<HTMLInputElement>("input[data-tb-cell]");
          if (newInputs && newInputs.length > 0) {
            newInputs[newInputs.length - 5]?.focus(); // focus first cell of new row (code)
          }
        }, 50);
      }
    } else if (e.key === "Tab" && e.shiftKey) {
      e.preventDefault();
      const grid = gridRef.current;
      if (!grid) return;
      const inputs = grid.querySelectorAll<HTMLInputElement>("input[data-tb-cell]");
      const currentKey = `${rowIdx}-${colIdx}`;
      const inputArr = Array.from(inputs);
      const currentIdx = inputArr.findIndex(el => el.dataset.tbCell === currentKey);
      if (currentIdx > 0) {
        inputArr[currentIdx - 1].focus();
        inputArr[currentIdx - 1].select();
      }
    }
  }, [entries.length]);

  const pullFromLedger = async () => {
    if (!mayPrepare || !can("ledger", "view") || !tenantId || !clientId || !scopedPeriod || importing || entries.length) return;
    setImporting(true);
    try {
      const { data: accounts, error: accErr } = await supabase.from("chart_of_accounts").select("id, code, name, account_type").eq("tenant_id", tenantId).order("code");
      if (accErr) throw accErr;
      const journals = await supabase.from("journal_entries").select("id", { count: "exact" }).eq("tenant_id", tenantId).eq("client_id", clientId).eq("is_posted", true)
        .gte("entry_date", scopedPeriod.period_start).lte("entry_date", scopedPeriod.period_end).limit(100);
      if (journals.error || journals.count == null || journals.data.length !== journals.count) throw new Error("Full posted-journal list unavailable. Use a verified trial balance export for larger periods.");
      if (!journals.data.length) throw new Error("No posted journals in the selected period");
      const lines = await supabase.from("journal_lines").select("journal_entry_id, account_id, debit, credit", { count: "exact" }).in("journal_entry_id", journals.data.map(j => j.id)).limit(1000);
      if (lines.error || lines.count == null || lines.data.length !== lines.count) throw new Error("Complete journal lines unavailable; import stopped");
      const balances = new Map<string, { debit: number; credit: number }>();
      const journalTotals = new Map(journals.data.map(j => [j.id, { debit: 0, credit: 0, count: 0 }]));
      const pence = (value: number) => {
        const amount = Math.round(value * 100);
        if (!Number.isFinite(value) || value < 0 || !Number.isSafeInteger(amount) || Math.abs(value * 100 - amount) > 0.00001) throw new Error("Invalid journal amount");
        return amount;
      };
      for (const line of lines.data) {
        const account = accounts.find(a => a.id === line.account_id);
        const journal = journalTotals.get(line.journal_entry_id);
        if (!account || !journal) throw new Error("A posted journal refers to an unavailable account");
        const debit = pence(line.debit), credit = pence(line.credit);
        if ((debit === 0) === (credit === 0)) throw new Error("A journal line must have a single nonzero side");
        const total = balances.get(account.id) ?? { debit: 0, credit: 0 };
        total.debit += debit; total.credit += credit; balances.set(account.id, total);
        journal.debit += debit; journal.credit += credit; journal.count++;
      }
      if ([...journalTotals.values()].some(j => j.count < 2 || !Number.isSafeInteger(j.debit) || !Number.isSafeInteger(j.credit) || j.debit !== j.credit)) throw new Error("Incomplete or unbalanced posted journal; correct the ledger before importing");
      const rows: TBEntry[] = accounts.filter(a => balances.has(a.id)).map((a, i) => ({
        account_code: a.code, account_name: a.name, account_type: a.account_type, debit_pence: balances.get(a.id)!.debit, credit_pence: balances.get(a.id)!.credit,
        adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "Period movements only — verify opening balances separately",
        sort_order: (i + 1) * 10, comparative_debit_pence: 0, comparative_credit_pence: 0,
      }));
      validateTrialBalance(rows);
      onChange(rows);
      toast.success("Posted period movements imported into the draft. Opening balances must be reconciled separately.");
    } catch (err: unknown) { toast.error(err instanceof Error ? err.message : "Ledger import unavailable"); }
    finally { setImporting(false); }
  };

  const bringForward = async (sourcePeriodId: string) => {
    if (!mayPrepare || !tenantId || !clientId || !scopedPeriod || importing || !priorPeriods.some(p => p.id === sourcePeriodId)) return;
    setImporting(true);
    try {
      const source = await supabase.from("accounts_periods").select("id").eq("tenant_id", tenantId).eq("client_id", clientId).eq("id", sourcePeriodId).lt("period_end", scopedPeriod.period_start).single();
      if (source.error || !source.data) throw new Error("Prior accounting period unavailable");
      const approval = await supabase.from("accounts_compliance_profiles").select("id, status").eq("tenant_id", tenantId).eq("period_id", sourcePeriodId).eq("status", "locked").single();
      if (approval.error || !approval.data) throw new Error("Only independently locked prior accounts can supply comparative figures");
      const prior = await supabase.from("trial_balance_entries").select("*", { count: "exact" }).eq("tenant_id", tenantId).eq("period_id", sourcePeriodId).order("sort_order");
      if (prior.error || prior.count == null || prior.data.length !== prior.count) throw new Error("Complete prior trial balance unavailable");
      const priorRows: TBEntry[] = prior.data.map(row => ({ ...row, adjustment_notes: row.adjustment_notes ?? "" }));
      validateTrialBalance(priorRows);
      if (statementTotals(priorRows).difference !== 0) throw new Error("Prior trial balance does not reconcile");
      if (entries.length) validateTrialBalance(entries);
      const byCode = new Map(priorRows.map(row => [row.account_code.trim(), row]));
      const merged = entries.map(row => {
        const sourceRow = byCode.get(row.account_code.trim());
        if (!sourceRow) return { ...row, comparative_debit_pence: 0, comparative_credit_pence: 0 };
        if (row.account_type !== sourceRow.account_type) throw new Error("Account classification changed: " + row.account_code + ". Reconcile the mapping first.");
        byCode.delete(row.account_code.trim());
        return { ...row, comparative_debit_pence: sourceRow.debit_pence + sourceRow.adjustment_debit_pence, comparative_credit_pence: sourceRow.credit_pence + sourceRow.adjustment_credit_pence };
      });
      for (const row of byCode.values()) merged.push({ account_code: row.account_code, account_name: row.account_name, account_type: row.account_type, debit_pence: 0, credit_pence: 0, adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "Comparative only — confirm opening balance and mapping", sort_order: (merged.length + 1) * 10, comparative_debit_pence: row.debit_pence + row.adjustment_debit_pence, comparative_credit_pence: row.credit_pence + row.adjustment_credit_pence });
      validateTrialBalance(merged);
      onChange(merged);
      setShowBfDialog(false);
      setShowComp(true);
      toast.success("Prior comparatives imported. Current balances preserved; opening balances require confirmation.");
    } catch (err: unknown) { toast.error(err instanceof Error ? err.message : "Comparative import unavailable"); }
    finally { setImporting(false); }
  };

  const loadTemplate = () => {
    const template = entityType === "sole_trader" ? DEFAULT_SOLE_TRADER_TB : DEFAULT_LTD_TB;
    onChange(template);
    toast.success("Template loaded — enter your balances");
  };

  const handleCSVImport = () => {
    const input = document.createElement("input");
    input.type = "file"; input.accept = ".csv";
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        const text = ev.target?.result as string;
        const lines = text.split("\n").filter(Boolean);
        const parsed: TBEntry[] = [];
        lines.slice(1).forEach((line, i) => {
          const cols = line.split(",").map(c => c.trim().replace(/^"|"$/g, ""));
          if (cols.length >= 4) {
            parsed.push({
              account_code: cols[0], account_name: cols[1], account_type: cols[2] || "expense",
              debit_pence: strToPence(cols[3]), credit_pence: strToPence(cols[4] || "0"),
              adjustment_debit_pence: 0, adjustment_credit_pence: 0, adjustment_notes: "",
              sort_order: (i + 1) * 10,
              comparative_debit_pence: strToPence(cols[5] || "0"), comparative_credit_pence: strToPence(cols[6] || "0"),
            });
          }
        });
        if (parsed.length > 0) { onChange(parsed); toast.success(`Imported ${parsed.length} lines from CSV`); }
        else { toast.error("No valid rows found. Expected: Code, Name, Type, Debit, Credit [, CompDr, CompCr]"); }
      };
      reader.readAsText(file);
    };
    input.click();
  };

  const addRow = () => {
    onChange([...entries, {
      account_code: "", account_name: "", account_type: "expense",
      debit_pence: 0, credit_pence: 0,
      adjustment_debit_pence: 0, adjustment_credit_pence: 0,
      adjustment_notes: "", sort_order: (entries.length + 1) * 10,
      comparative_debit_pence: 0, comparative_credit_pence: 0,
    }]);
  };

  const removeRow = (idx: number) => { if (!entries[idx] || entries[idx].id || isCutoffRow(entries[idx])) return; onChange(entries.filter((_, i) => i !== idx)); };

  const updateEntry = (idx: number, field: keyof TBEntry, value: any) => {
    if (!entries[idx]) return;
    if (isCutoffRow(entries[idx]) && ["account_code","account_type","adjustment_debit_pence","adjustment_credit_pence","adjustment_notes"].includes(field)) return;
    onChange(entries.map((entry,i)=>i===idx?{...entry,[field]:value}:entry));
  };

  const selectAccount = (idx: number, acc: { code: string; name: string; account_type: string }) => {
    if (!entries[idx] || isCutoffRow(entries[idx])) return;
    const next = [...entries];
    next[idx] = { ...next[idx], account_code: acc.code, account_name: acc.name, account_type: acc.account_type };
    onChange(next);
  };

  const totalDebit = entries.reduce((a, e) => a + e.debit_pence, 0);
  const totalCredit = entries.reduce((a, e) => a + e.credit_pence, 0);
  const adjTotalDebit = entries.reduce((a, e) => a + e.adjustment_debit_pence, 0);
  const adjTotalCredit = entries.reduce((a, e) => a + e.adjustment_credit_pence, 0);
  const compTotalDebit = entries.reduce((a, e) => a + (e.comparative_debit_pence || 0), 0);
  const compTotalCredit = entries.reduce((a, e) => a + (e.comparative_credit_pence || 0), 0);
  const balanced = totalDebit === totalCredit;
  const finalDebit = totalDebit + adjTotalDebit;
  const finalCredit = totalCredit + adjTotalCredit;
  const difference = Math.abs(totalDebit - totalCredit);

  return (
    <div className="space-y-4">
      {/* Balance status bar */}
      <div className={`flex items-center gap-3 p-3 rounded-lg border-2 ${balanced ? "border-[hsl(var(--success))]/30 bg-[hsl(var(--success))]/5" : "border-destructive/30 bg-destructive/5"}`}>
        {balanced ? <CheckCircle2 className="w-5 h-5 text-[hsl(var(--success))]" /> : <AlertTriangle className="w-5 h-5 text-destructive" />}
        <div className="flex-1">
          <span className="text-sm font-semibold">
            {balanced ? "Trial Balance is balanced" : `Out of balance by £${penceToStr(difference)}`}
          </span>
          <span className="text-xs text-muted-foreground ml-3">
            Dr £{penceToStr(totalDebit)} / Cr £{penceToStr(totalCredit)}
            {showAdj && ` · Adjusted: Dr £${penceToStr(finalDebit)} / Cr £${penceToStr(finalCredit)}`}
          </span>
        </div>
        <Badge variant={balanced ? "default" : "destructive"}>{entries.length} accounts</Badge>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base">Trial Balance</CardTitle>
              <CardDescription>Import posted period movements into an empty draft, then reconcile opening balances. Prior-year import supplies comparatives only. Existing saved rows are preserved.</CardDescription>
            </div>
            <div className="flex gap-2 flex-wrap">
              <Button variant="default" size="sm" onClick={pullFromLedger} disabled={!scopedPeriod || !mayPrepare || !can("ledger", "view") || importing || entries.length > 0} className="gap-1">
                <Database className="w-3.5 h-3.5" /> Import Period Movements
              </Button>
              {priorPeriods.length > 0 && (
                <Button variant="outline" size="sm" onClick={() => setShowBfDialog(true)} disabled={importing || !mayPrepare} className="gap-1">
                  <RotateCcw className="w-3.5 h-3.5" /> Import Comparatives
                </Button>
              )}
              <Button variant="outline" size="sm" disabled={importing || entries.length > 0 || !mayPrepare} onClick={loadTemplate}>
                <Download className="w-3.5 h-3.5 mr-1" /> Load Template
              </Button>
              <Button variant="outline" size="sm" disabled={importing || entries.length > 0 || !mayPrepare} onClick={handleCSVImport}>
                <Upload className="w-3.5 h-3.5 mr-1" /> Import CSV
              </Button>
              <Button variant="outline" size="sm" onClick={() => setShowAdj(!showAdj)}>
                {showAdj ? "Hide Adjustments" : "Show Adjustments"}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setShowComp(!showComp)}>
                {showComp ? "Hide Comparative" : "Show Comparative"}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div ref={gridRef} className="border rounded-lg overflow-auto max-h-[600px]">
            <Table>
              <TableHeader className="sticky top-0 bg-muted z-10">
                <TableRow>
                  <TableHead className="w-24">Code</TableHead>
                  <TableHead className="min-w-[180px]">Account Name</TableHead>
                  <TableHead className="w-24">Type</TableHead>
                  <TableHead className="w-28 text-right">Debit £</TableHead>
                  <TableHead className="w-28 text-right">Credit £</TableHead>
                  {showAdj && <>
                    <TableHead className="w-28 text-right bg-accent/30">Adj Dr £</TableHead>
                    <TableHead className="w-28 text-right bg-accent/30">Adj Cr £</TableHead>
                    <TableHead className="w-28 text-right">Final Dr £</TableHead>
                    <TableHead className="w-28 text-right">Final Cr £</TableHead>
                  </>}
                  {showComp && <>
                    <TableHead className="w-28 text-right bg-accent/30">Comp Dr £</TableHead>
                    <TableHead className="w-28 text-right bg-accent/30">Comp Cr £</TableHead>
                  </>}
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((entry, idx) => (
                  <TableRow key={idx} className="text-sm">
                    <TableCell className="p-1">
                      {isCutoffRow(entry)?<span className="text-xs font-medium" title="Controlled cut-off workpaper">{entry.account_code} · Cut-off</span>:<AccountCodeCell
                        value={entry.account_code}
                        onChange={(v) => updateEntry(idx, "account_code", v)}
                        onSelectAccount={(acc) => selectAccount(idx, acc)}
                        accounts={coaAccounts}
                      />}
                    </TableCell>
                    <TableCell className="p-1">
                      <Input className="h-8 text-xs" value={entry.account_name}
                        data-tb-cell={`${idx}-1`}
                        onChange={(e) => updateEntry(idx, "account_name", e.target.value)}
                        onKeyDown={(e) => handleKeyDown(e, idx, 1)} />
                    </TableCell>
                    <TableCell className="p-1">
                      <Select value={entry.account_type} disabled={isCutoffRow(entry)} onValueChange={(v) => updateEntry(idx, "account_type", v)}>
                        <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {ACCOUNT_TYPES.map(t => <SelectItem key={t} value={t} className="capitalize text-xs">{t}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell className="p-1">
                      <Input className="h-8 text-xs text-right font-mono" type="number" step="0.01"
                        data-tb-cell={`${idx}-3`}
                        value={penceToStr(entry.debit_pence)}
                        onChange={(e) => updateEntry(idx, "debit_pence", strToPence(e.target.value))}
                        onKeyDown={(e) => handleKeyDown(e, idx, 3)}
                        onFocus={(e) => e.target.select()} />
                    </TableCell>
                    <TableCell className="p-1">
                      <Input className="h-8 text-xs text-right font-mono" type="number" step="0.01"
                        data-tb-cell={`${idx}-4`}
                        value={penceToStr(entry.credit_pence)}
                        onChange={(e) => updateEntry(idx, "credit_pence", strToPence(e.target.value))}
                        onKeyDown={(e) => handleKeyDown(e, idx, 4)}
                        onFocus={(e) => e.target.select()} />
                    </TableCell>
                    {showAdj && <>
                      <TableCell className="p-1 bg-accent/10">
                        <Input className="h-8 text-xs text-right font-mono" type="number" step="0.01"
                          disabled={isCutoffRow(entry)} data-tb-cell={`${idx}-5`}
                          value={penceToStr(entry.adjustment_debit_pence)}
                          onChange={(e) => updateEntry(idx, "adjustment_debit_pence", strToPence(e.target.value))}
                          onKeyDown={(e) => handleKeyDown(e, idx, 5)}
                          onFocus={(e) => e.target.select()} />
                      </TableCell>
                      <TableCell className="p-1 bg-accent/10">
                        <Input className="h-8 text-xs text-right font-mono" type="number" step="0.01"
                          disabled={isCutoffRow(entry)} data-tb-cell={`${idx}-6`}
                          value={penceToStr(entry.adjustment_credit_pence)}
                          onChange={(e) => updateEntry(idx, "adjustment_credit_pence", strToPence(e.target.value))}
                          onKeyDown={(e) => handleKeyDown(e, idx, 6)}
                          onFocus={(e) => e.target.select()} />
                      </TableCell>
                      <TableCell className="p-1 text-right text-xs font-medium font-mono">
                        {penceToStr(entry.debit_pence + entry.adjustment_debit_pence)}
                      </TableCell>
                      <TableCell className="p-1 text-right text-xs font-medium font-mono">
                        {penceToStr(entry.credit_pence + entry.adjustment_credit_pence)}
                      </TableCell>
                    </>}
                    {showComp && <>
                      <TableCell className="p-1 bg-accent/10">
                        <Input className="h-8 text-xs text-right font-mono" type="number" step="0.01"
                          data-tb-cell={`${idx}-8`}
                          value={penceToStr(entry.comparative_debit_pence || 0)}
                          onChange={(e) => updateEntry(idx, "comparative_debit_pence", strToPence(e.target.value))}
                          onKeyDown={(e) => handleKeyDown(e, idx, 8)}
                          onFocus={(e) => e.target.select()} />
                      </TableCell>
                      <TableCell className="p-1 bg-accent/10">
                        <Input className="h-8 text-xs text-right font-mono" type="number" step="0.01"
                          data-tb-cell={`${idx}-9`}
                          value={penceToStr(entry.comparative_credit_pence || 0)}
                          onChange={(e) => updateEntry(idx, "comparative_credit_pence", strToPence(e.target.value))}
                          onKeyDown={(e) => handleKeyDown(e, idx, 9)}
                          onFocus={(e) => e.target.select()} />
                      </TableCell>
                    </>}
                    <TableCell className="p-1">
                      <Button variant="ghost" size="sm" className="h-7 w-7 p-0" disabled={!!entry.id || importing || isCutoffRow(entry)} aria-label="Remove unsaved row" onClick={() => removeRow(idx)}>
                        <Trash2 className="w-3.5 h-3.5 text-destructive" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {/* Totals row */}
                <TableRow className="font-bold border-t-2 bg-muted/50">
                  <TableCell colSpan={3} className="text-right text-xs p-2">Totals</TableCell>
                  <TableCell className="text-right text-xs p-2 font-mono">{penceToStr(totalDebit)}</TableCell>
                  <TableCell className="text-right text-xs p-2 font-mono">{penceToStr(totalCredit)}</TableCell>
                  {showAdj && <>
                    <TableCell className="text-right text-xs p-2 font-mono bg-accent/10">{penceToStr(adjTotalDebit)}</TableCell>
                    <TableCell className="text-right text-xs p-2 font-mono bg-accent/10">{penceToStr(adjTotalCredit)}</TableCell>
                    <TableCell className="text-right text-xs p-2 font-mono">{penceToStr(finalDebit)}</TableCell>
                    <TableCell className="text-right text-xs p-2 font-mono">{penceToStr(finalCredit)}</TableCell>
                  </>}
                  {showComp && <>
                    <TableCell className="text-right text-xs p-2 font-mono bg-accent/10">{penceToStr(compTotalDebit)}</TableCell>
                    <TableCell className="text-right text-xs p-2 font-mono bg-accent/10">{penceToStr(compTotalCredit)}</TableCell>
                  </>}
                  <TableCell />
                </TableRow>
              </TableBody>
            </Table>
          </div>

          <div className="flex items-center justify-between mt-3">
            <Button variant="outline" size="sm" onClick={addRow}>
              <Plus className="w-3.5 h-3.5 mr-1" /> Add Row
            </Button>
            {showComp && (
              <span className="text-xs text-muted-foreground">
                Comp: Dr £{penceToStr(compTotalDebit)} / Cr £{penceToStr(compTotalCredit)}
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Bring Forward Dialog */}
      <Dialog open={showBfDialog} onOpenChange={setShowBfDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Import comparatives from a prior period</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Only internally reviewer-locked prior periods are accepted. Importing replaces the comparative column, not current balances. Confirm opening balances and prior-year mapping separately.
            </p>
            {priorPeriods.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">No prior periods found.</p>
            ) : (
              <div className="space-y-2">
                {priorPeriods.map((pp: any) => (
                  <Button key={pp.id} variant="outline" className="w-full justify-between" disabled={importing} onClick={() => bringForward(pp.id)}>
                    <span>
                      {new Date(pp.period_start).toLocaleDateString("en-GB", { month: "short", year: "numeric" })} – {new Date(pp.period_end).toLocaleDateString("en-GB", { month: "short", year: "numeric" })}
                    </span>
                    <Badge variant={pp.status === "filed" ? "default" : "secondary"} className="text-xs capitalize">{pp.status}</Badge>
                  </Button>
                ))}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
