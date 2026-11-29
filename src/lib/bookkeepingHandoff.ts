import { inspectQuickEntryLines, parsePence } from "./quickEntry";

export function accountsWorkspaceLink(clientId: string, periodId?: string, step?: "tb"): string {
  const params = new URLSearchParams({ client: clientId });
  if (periodId) params.set("period", periodId);
  if (periodId && step) params.set("step", step);
  return "/accounts?" + params.toString();
}

export function validAccountingDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

export function buildManualJournal(lines: readonly { account_id: string; debit: string; credit: string; description: string }[], activeAccountIds: ReadonlySet<string>) {
  const result = lines.filter(l => l.account_id || l.debit.trim() || l.credit.trim() || l.description.trim()).map(l => {
    if (!activeAccountIds.has(l.account_id)) throw new Error("Choose an active ledger account for every line");
    return {
      account_id: l.account_id,
      debit: (l.debit.trim() ? parsePence(l.debit) : 0) / 100,
      credit: (l.credit.trim() ? parsePence(l.credit) : 0) / 100,
      description: l.description.trim() || null,
    };
  });
  if (inspectQuickEntryLines(result).status !== "balanced") throw new Error("A journal requires two or more valid lines and exactly equal debits and credits");
  return result;
}

export function londonAccountingDate(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? "";
  return get("year") + "-" + get("month") + "-" + get("day");
}
