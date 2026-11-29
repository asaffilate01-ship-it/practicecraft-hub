const questions: Record<string, string> = {
  bank_reconciled: "Do all bank, credit card and cash balances agree to the period-end statements? Record missing accounts and reconciling items.",
  sales_evidence: "Have sales, cash receipts, sundry income, refunds, deferred income and completeness/cut-off been checked?",
  purchase_evidence: "Have supplier invoices, receipts, business/private use, VAT eligibility and outstanding creditors been checked?",
  duplicates_resolved: "Have possible duplicate documents and bank postings been resolved against the source evidence?",
  unexplained_cash: "Has the client explained unclassified cash, drawings, personal payments and other unsupported items?",
  opening_balances: "Do opening balances, comparatives, retained earnings and asset schedules agree to the previous approved accounts and closing trial balance?",
  fixed_assets: "Which items are capital expenditure rather than expenses? Confirm additions, disposals, useful lives and supporting asset register.",
  depreciation: "Confirm depreciation methods, useful lives, charge, disposals and accumulated depreciation against the asset register.",
  accruals: "Confirm debtors, creditors, payroll, VAT, loans, director balances, stock/WIP and accrued or deferred income and expenses as applicable.",
  prepayments: "Confirm prepaid costs and income allocation across the accounting period; retain the supporting schedule.",
  tax_bridge: "Confirm applicable tax treatment, disallowable costs, capital allowances, losses/reliefs and tax provision with the responsible tax preparer.",
  disclosures: "Confirm applicable accounting framework, entity eligibility, related parties, dividends, share capital, going concern, post-period events and required disclosures.",
};

export const requiredConfirmationKeys=Object.freeze(Object.keys(questions));

export function confirmationQuestion(key: string, title: string): string {
  return questions[key] ?? `Confirm the evidence and conclusion for: ${title}`;
}

export const confirmationStatuses = ["not_started", "in_progress", "complete", "blocked", "not_applicable"] as const;
export function validatedConfirmation(status: string, notes: string) {
  const note = notes.trim();
  if (!confirmationStatuses.some(value => value === status)) throw new Error("Choose a valid confirmation status");
  if (note.length > 2000) throw new Error("Use no more than 2,000 characters");
  if (["complete", "not_applicable", "blocked"].includes(status) && note.length < 12) {
    throw new Error("Record the evidence, reason or outstanding question (at least 12 characters)");
  }
  return { status, notes: note || null };
}

export function isDocumentedConfirmation(check: {status: string; notes: string | null}) {
  return ["complete", "not_applicable"].includes(check.status) && (check.notes?.trim().length ?? 0) >= 12;
}
