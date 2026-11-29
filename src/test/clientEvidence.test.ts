import { describe, expect, it } from "vitest";
import { evidenceCategory, evidenceFilename, evidenceMime, validateEvidenceBatch, MAX_EVIDENCE_BYTES } from "@/lib/clientEvidence";
import { confirmationQuestion, validatedConfirmation, isDocumentedConfirmation } from "@/lib/accountsConfirmations";

describe("Client accounting evidence intake", () => {
  it("maps prior accounts, trial balances and payroll to existing permitted document types", () => {
    for (const id of ["prior_accounts", "trial_balance", "payroll", "working_papers"]) expect(evidenceCategory(id).type).toBe("other");
    expect(evidenceCategory("bank_statement").type).toBe("bank_statement");
    expect(evidenceCategory("invalid").id).toBe("other");
  });
  it("recognises supported documents and preserves a conservative MIME fallback", () => {
    expect(evidenceMime({ name: "prior.pdf", type: "application/pdf", size: 10 })).toBe("application/pdf");
    expect(evidenceMime({ name: "bank.csv", type: "", size: 12 })).toBe("text/csv");
  });
  it("rejects unsupported, mismatched, empty and oversized files", () => {
    for (const file of [
      { name: "malware.exe", type: "", size: 1 },
      { name: "test.pdf", type: "text/html", size: 10 },
      { name: "empty.jpg", type: "image/jpeg", size: 0 },
      { name: "big.pdf", type: "application/pdf", size: MAX_EVIDENCE_BYTES + 1 },
    ]) expect(() => evidenceMime(file)).toThrow();
  });
  it("limits batches and strips path characters from storage filenames", () => {
    const file = { name: "receipt.pdf", type: "application/pdf", size: 10 };
    expect(validateEvidenceBatch([file])).toHaveLength(1);
    expect(() => validateEvidenceBatch([])).toThrow();
    expect(() => validateEvidenceBatch(Array.from({ length: 11 }, () => file))).toThrow();
    expect(evidenceFilename("../a/b.pdf")).not.toContain("/");
  });
});
describe("Accountant confirmations", () => {
  it("asks specific questions about prior accounts and adjustments", () => {
    expect(confirmationQuestion("opening_balances", "Opening")).toContain("previous approved accounts");
    expect(confirmationQuestion("fixed_assets", "Assets")).toContain("capital expenditure");
    expect(confirmationQuestion("unknown", "Other check")).toContain("Other check");
  });
  it("requires a documented reason for completed, blocked or not-applicable decisions", () => {
    for (const status of ["complete", "blocked", "not_applicable"]) expect(() => validatedConfirmation(status, "yes")).toThrow();
    expect(validatedConfirmation("complete", " Confirmed against signed accounts. ")).toEqual({status:"complete", notes:"Confirmed against signed accounts."});
    expect(() => validatedConfirmation("invalid", "A sufficient reason")).toThrow();
    expect(validatedConfirmation("not_started", "")).toEqual({status:"not_started", notes:null});
  });
  it("does not count undocumented or blocked controls as confirmed", () => {
    expect(isDocumentedConfirmation({status:"complete", notes:null})).toBe(false);
    expect(isDocumentedConfirmation({status:"blocked", notes:"Awaiting bank statements"})).toBe(false);
    expect(isDocumentedConfirmation({status:"not_applicable", notes:"No assets in the period"})).toBe(true);
  });
});
