# Financial PDF evidence review — TaxLounge

This phase adds a read-only preview for existing client PDFs classified as previous accounts or trial balance. The document library opens the review workpaper; no upload or accounting import happens as a consequence of previewing. The server uses the caller JWT, confirms staff membership, documents.view, accounts.view, accounts.prepare and ocr.view, validates the exact tenant/client/document and source metadata, downloads through private storage under the caller's access, and rechecks access and metadata before returning the result.

## Provider configuration and limits

The operator must separately approve financial PDF processing. Do not reuse receipt-only approval by default. The server-only secret TAXLOUNGE_FINANCIAL_PDF_CONNECTIONS_JSON uses the same per-local-tenant object shape as the receipt-provider binding (provider, model, apiKey, approved, approvalRef). Use a dedicated approved API project and verify privacy, data residency/retention, lawful basis, provider usage limits and approved model capability. No client-selected endpoint, model or prompt; no Lovable fallback.

PDF input is limited to 5 MiB by recorded and downloaded size, with a PDF header check. This is not full PDF parsing, malware scanning or verified page counting. The output has a 3,000-token ceiling and a maximum of 40 transcribed cells; API input costs still depend on PDF pages and image/text content. The user must inspect the file and approve each request. No automatic retries. store=false does not guarantee zero provider retention. Provider processing is not enabled by this PR: no secrets are provisioned and no real documents are transmitted.

The fixed request transcribes printed amount strings, section labels, column headings and suggested physical page numbers. These are model assertions, not verified page citations. Never assume that an omitted cell is zero, reconstruct a complete trial balance from published accounts, or treat a preview as a statutory statement. Currency, period and units are printed labels, not normalised balances.

The reviewer checks the source PDF, accepts or excludes each returned cell and records a note. The local CSV export includes source ID, version, SHA-256, response/model, page references, printed labels and review decisions. Spreadsheet formula-like strings are neutralised. It is an evidence schedule, not a valid trial balance import. The preview and reviewer decisions are not persisted or approved on the server. Retain the reviewed schedule through the document library if required. The existing confirmed trial balance intake remains separate.

## Legacy OCR endpoint

The older OCR ledger suggestion approve/reject routes return HTTP 410. The unsafe direct multi-step journal writer and caller-defined override lines are removed. Existing suggestion records are not changed, deleted, converted or reposted. Historical OCR job/suggestion GET routes remain available as bounded tenant-scoped metadata views, with no raw provider payloads or nested financial detail. Any external consumer relying on the old response shape or mutation routes needs to migrate. Existing post_receipt_review is the supported supervised posting workflow; historical suggestions without a valid receipt extraction require manual reconciliation. This does not harden every generic journal CRUD policy.

## Acceptance

Run CI including Deno typecheck of ocr and mocked financial PDF tests. Before deployment verify the correct TaxLounge Supabase project, matching frontend and Edge Function deployment, current storage RLS, approved binding, and real browser accessibility/viewport testing. Use synthetic sample PDFs first to check source scopes, encrypted/corrupt files, signs/units, PDF page references, provider refusals and partial responses. Validate metadata/version and document storage immutability: the current source hash identifies bytes sent, while the post-extraction metadata check is not an atomic content lock. No database migration, production deployment or statutory filing is part of this PR.

Provider API references:
- https://platform.openai.com/docs/guides/pdf-files
- https://platform.openai.com/docs/guides/structured-outputs
- https://platform.openai.com/docs/guides/your-data
