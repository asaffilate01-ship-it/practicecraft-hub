export const evidenceCategories = [
  { id: "receipt", label: "Receipts & expenses", type: "receipt", hint: "Purchase receipts, travel, cash and other expenses" },
  { id: "invoice", label: "Invoices", type: "invoice", hint: "Sales and supplier invoices, credit notes" },
  { id: "bank_statement", label: "Bank statements", type: "bank_statement", hint: "Business bank and credit card statements" },
  { id: "prior_accounts", label: "Previous accounts", type: "other", hint: "Previous signed accounts and comparative figures" },
  { id: "trial_balance", label: "Trial balances & ledgers", type: "other", hint: "Opening/closing trial balances and accounting exports" },
  { id: "payroll", label: "Payroll records", type: "other", hint: "Salary, payroll summaries and pension schedules" },
  { id: "tax", label: "Tax records", type: "other", hint: "Tax returns, computations and correspondence" },
  { id: "working_papers", label: "Year-end supporting records", type: "other", hint: "Assets, stock, loans, accruals, sundry income and expenses" },
  { id: "id_document", label: "Identity documents", type: "id_document", hint: "Requested identity evidence" },
  { id: "correspondence", label: "Correspondence", type: "correspondence", hint: "Letters and other supporting communications" },
  { id: "other", label: "Other evidence", type: "other", hint: "Any other requested accounting records" },
] as const;
export type EvidenceCategory = typeof evidenceCategories[number]["id"];

export function evidenceCategory(value: unknown) {
  return evidenceCategories.find(category => category.id === value) ?? evidenceCategories[evidenceCategories.length - 1];
}

export const MAX_EVIDENCE_FILES = 10;
export const MAX_EVIDENCE_BYTES = 20 * 1024 * 1024;
const mimeByExtension: Record<string, readonly string[]> = {
  pdf: ["application/pdf"], jpg: ["image/jpeg"], jpeg: ["image/jpeg"], png: ["image/png"], webp: ["image/webp"],
  csv: ["text/csv", "application/csv", "application/vnd.ms-excel"],
  xls: ["application/vnd.ms-excel"], xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  doc: ["application/msword"], docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
};
export function evidenceMime(file: { name: string; type: string; size: number }): string {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const mimes = mimeByExtension[ext];
  if (!mimes || !file.name.includes(".") || (file.type && !mimes.includes(file.type))) throw new Error("Use a supported PDF, image, CSV, Excel or Word file");
  if (!Number.isSafeInteger(file.size) || file.size <= 0 || file.size > MAX_EVIDENCE_BYTES) throw new Error("Each file must be between 1 byte and 20 MB");
  return file.type || mimes[0];
}

export function evidenceFilename(name: string) {
  return name.normalize("NFKC").replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120) || "evidence";
}

export function validateEvidenceBatch(files: readonly { name: string; type: string; size: number }[]) {
  if (!files.length || files.length > MAX_EVIDENCE_FILES) throw new Error("Choose between 1 and 10 files");
  return files.map(file => ({ name: file.name, mime: evidenceMime(file) }));
}
