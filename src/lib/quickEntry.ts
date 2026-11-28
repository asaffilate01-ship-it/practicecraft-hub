export type QuickEntryKind = "purchase" | "sales" | "petty_cash";
type Account = { id: string; code: string; account_type: string };
export type QuickEntryLine = { account_id: string; debit: number; credit: number; description: string };

export function parsePence(value: string): number {
  const text = value.trim();
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(text)) throw new Error("Enter a positive amount with at most two decimal places");
  const [whole, fraction = ""] = text.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export function buildQuickEntry(kind: QuickEntryKind, form: {
  net_amount: string; vat_amount: string; account_id: string; bank_account_id: string;
  description: string; supplier_or_customer: string; date: string;
}, accounts: Account[]): QuickEntryLine[] {
  const net = parsePence(form.net_amount);
  const vat = form.vat_amount.trim() ? parsePence(form.vat_amount) : 0;
  if (!net || !form.supplier_or_customer.trim()) throw new Error("Enter a positive net amount and counterparty");
  const date = new Date(form.date + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== form.date) throw new Error("Enter a valid date");
  const account = accounts.find(a => a.id === form.account_id);
  if (!account || account.account_type !== (kind === "sales" ? "income" : "expense")) throw new Error("Select an eligible income or expense account");
  const control = kind === "petty_cash" ? accounts.find(a => a.id === form.bank_account_id && a.code.startsWith("10") && a.account_type === "asset") : accounts.find(a => a.code === (kind === "sales" ? "1100" : "2000") && a.account_type === (kind === "sales" ? "asset" : "liability"));
  if (!control || control.id === account.id) throw new Error("Required debtor, creditor or bank account is missing");
  const vatAccount = vat ? accounts.find(a => a.code === "1300") : undefined;
  if (vat && (!vatAccount || [account.id, control.id].includes(vatAccount.id))) throw new Error("VAT control account is missing");
  const lines: QuickEntryLine[] = [];
  const add = (id: string, debit: number, credit: number, description: string) => lines.push({ account_id: id, debit: debit / 100, credit: credit / 100, description });
  if (kind === "sales") {
    add(control.id, net + vat, 0, form.supplier_or_customer);
    add(account.id, 0, net, form.description);
    if (vatAccount) add(vatAccount.id, 0, vat, "Output VAT — review treatment");
  } else {
    add(account.id, net, 0, form.description);
    if (vatAccount) add(vatAccount.id, vat, 0, "Input VAT — review eligibility");
    add(control.id, 0, net + vat, form.supplier_or_customer);
  }
  return lines;
}

/** Inspect persisted lines without assuming that a draft header proves completeness. */
export function inspectQuickEntryLines(lines: readonly { debit: number; credit: number }[] | null | undefined) {
  if (!lines) return { status: "unknown" as const, debitPence: 0, creditPence: 0 };
  let debitPence = 0, creditPence = 0;
  for (const line of lines) {
    const debit = Math.round(line.debit * 100), credit = Math.round(line.credit * 100);
    if (!Number.isSafeInteger(debit) || !Number.isSafeInteger(credit) ||
        Math.abs(line.debit * 100 - debit) > 0.0001 || Math.abs(line.credit * 100 - credit) > 0.0001 ||
        debit < 0 || credit < 0 || (debit > 0) === (credit > 0)) {
      return { status: "invalid" as const, debitPence: 0, creditPence: 0 };
    }
    debitPence += debit;
    creditPence += credit;
    if (!Number.isSafeInteger(debitPence) || !Number.isSafeInteger(creditPence)) return { status: "invalid" as const, debitPence: 0, creditPence: 0 };
  }
  return { status: lines.length >= 2 && debitPence > 0 && debitPence === creditPence ? "balanced" as const : "incomplete" as const, debitPence, creditPence };
}
