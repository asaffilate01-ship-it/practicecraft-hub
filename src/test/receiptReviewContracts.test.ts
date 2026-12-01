// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
describe("TaxLounge OCR intake safety", () => {
  it("returns no model-generated journal or financial approval without separate RPC", () => {
    const scanner = readFileSync("src/components/bookkeeping/ReceiptUploader.tsx", "utf8");
    expect(scanner).not.toContain('from("journal_entries")');
    expect(scanner).not.toContain('from("journal_lines")');
    expect(scanner).toContain('navigate(`/receipt-reviews?');
    const queue = readFileSync("src/pages/ReceiptReviewQueue.tsx", "utf8");
    expect(queue).toContain('supabase.rpc("post_receipt_review"');
    expect(queue).not.toContain('from("journal_entries")');
  });
  it("requires entitled source access and complete review records before posting", () => {
    const queue = readFileSync("src/pages/ReceiptReviewQueue.tsx", "utf8");
    expect(queue).toContain('nav.hasWorkspace("/receipt-reviews")');
    expect(queue).toContain('const canReadSource = canView && can("documents", "view")');
    expect(queue.match(/enabled: canReadSource && ids.length > 0/g)).toHaveLength(2);
    expect(queue).toContain("ids.every(id=>docMap.has(id))");
    expect(queue).toContain("!canApprove || !reviewRecordsReady || uncertain");
    expect(queue).toContain("Posting outcome not confirmed");
    expect(queue).toContain("Refresh review records");
  });
  it("validates AI output BEFORE uploading and writing protected extraction records", () => {
    const api = readFileSync("supabase/functions/receipt-ocr/index.ts", "utf8");
    const approval = api.indexOf("await extractReceipt(binding");
    const provider = readFileSync("supabase/functions/_shared/receiptProvider.ts", "utf8");
    expect(provider).toContain("validateReceipt(parsed)");
    expect(api).not.toContain("ai.gateway.lovable.dev");
    expect(api).not.toContain("LOVABLE_API_KEY");
    expect(api).toContain("TAXLOUNGE_RECEIPT_OCR_CONNECTIONS_JSON");
    expect(api).toContain("provider_consent");
    expect(api).not.toContain(".remove([filePath])");
    expect(api).not.toContain(".delete()");
    expect(api).toContain("if (duplicateError)");
    const upload = api.indexOf(".upload(filePath, file");
    const save = api.indexOf('extractionWriter\n      .from("receipt_extractions")');
    expect(approval).toBeGreaterThan(0);
    expect(upload).toBeGreaterThan(approval);
    expect(save).toBeGreaterThan(upload);
    expect(api).toContain('SUPABASE_SERVICE_ROLE_KEY');
    expect(api).toContain('await requirePermissions(supabase, actor, ["documents.upload", "ledger.view", "ocr.view"])');
  });
});
