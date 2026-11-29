import type { TBEntry } from "@/components/accounts/TrialBalanceStep";

const types = ["asset", "liability", "equity", "income", "expense"];
export const monetaryFields = ["debit_pence", "credit_pence", "adjustment_debit_pence", "adjustment_credit_pence", "comparative_debit_pence", "comparative_credit_pence"] as const;

export function validateTrialBalance(entries: readonly TBEntry[]) {
  if (entries.length === 0) throw new Error("Enter or import a trial balance first");
  const codes = new Set<string>();
  for (const row of entries) {
    const code = row.account_code.trim();
    if (!code || !row.account_name.trim() || !types.includes(row.account_type)) throw new Error("Every trial balance row needs a valid account code, name and classification");
    if (codes.has(code)) throw new Error("Duplicate trial balance account code: " + code);
    codes.add(code);
    for (const field of monetaryFields) if (!Number.isSafeInteger(row[field]) || row[field] < 0) throw new Error("Invalid whole-pence amount for account " + code);
  }
}
export function debitBalance(entry: TBEntry, prior = false) {
  return prior ? entry.comparative_debit_pence - entry.comparative_credit_pence :
    entry.debit_pence + entry.adjustment_debit_pence - entry.credit_pence - entry.adjustment_credit_pence;
}
export function presentedBalance(entry: TBEntry, prior = false) {
  const balance = debitBalance(entry, prior);
  return ["income", "liability", "equity"].includes(entry.account_type) ? -balance : balance;
}
export function statementTotals(entries: readonly TBEntry[], prior = false) {
  const sum = (type: string, predicate: (entry: TBEntry) => boolean = () => true) =>
    entries.filter(entry => entry.account_type === type && predicate(entry)).reduce((total, entry) => total + presentedBalance(entry, prior), 0);
  const income = sum("income");
  const costOfSales = sum("expense", row => row.account_code.startsWith("5"));
  const overheads = sum("expense", row => !row.account_code.startsWith("5"));
  const assets = sum("asset"), liabilities = sum("liability"), equity = sum("equity");
  const profit = income - costOfSales - overheads;
  return { income, costOfSales, overheads, assets, liabilities, equity, grossProfit: income - costOfSales, profit, netAssets: assets - liabilities, equityAndProfit: equity + profit, difference: assets - liabilities - equity - profit };
}

/** Preserve saved rows by code or identity; never silently remove an existing account. */
export function retainSavedAccounts<T extends { id: string; account_code: string }>(draft: readonly TBEntry[], saved: readonly T[]) {
  validateTrialBalance(draft);
  const savedByCode = new Map(saved.map(row => [row.account_code.trim(), row]));
  if (savedByCode.size !== saved.length) throw new Error("Existing account codes are ambiguous. Reconcile duplicate codes first.");
  const used = new Set<string>();
  const result = draft.map(row => {
    const previous = row.id ? saved.find(item => item.id === row.id) : savedByCode.get(row.account_code.trim());
    if (row.id && !previous) throw new Error("Trial balance contains an unknown saved row");
    if (previous && used.has(previous.id)) throw new Error("Duplicate saved trial balance row");
    if (previous) used.add(previous.id);
    return { row, previous };
  });
  if (used.size !== saved.length) throw new Error("Saved accounts cannot be removed by a bulk draft save. Restore the missing rows before saving.");
  return result;
}
