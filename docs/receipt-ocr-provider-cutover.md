# Receipt OCR provider cutover — TaxLounge

This release replaces the Lovable AI call in **receipt-ocr only**. Other historic AI endpoints are not migrated by this change. Receipt extraction is disabled for a practice without an explicitly approved server-side binding. The browser never receives the provider credential and cannot select a provider, endpoint or model.

## Operator configuration (not performed by this PR)

Confirm the correct TaxLounge Supabase project and an authorised practice-specific OpenAI project. Review the data processing agreement, lawful basis, data minimisation, retention/residency requirements and applicable client terms. Configure provider usage limits and monitoring separately; this endpoint limits a request and a response, not aggregate practice expenditure. A provider request may be chargeable even when extraction fails. Never put credentials in source code, a VITE_ variable, screenshots or client messages.

Provision the server-only Edge Function secret TAXLOUNGE_RECEIPT_OCR_CONNECTIONS_JSON. Its value is an object keyed by the exact local tenant UUID, containing provider ("openai"), approved (boolean), model (a supported vision/structured-output model selected and tested by the operator), apiKey (the dedicated project secret), and approvalRef (the recorded approval reference). The model is never accepted from the browser. No automatic fallback to Lovable or to another provider exists. Keep unapproved tenants unbound; remove a binding to disable processing. Do not deploy this function without its matching frontend and approved configuration.

## Controls

- Staff authentication, existing documents.upload, ledger.view and ocr.view checks, and tenant/client validation precede processing.
- An explicit per-batch UI confirmation and matching request field are required. This is an operational acknowledgement, not a substitute for privacy/legal approval.
- Only JPEG, PNG and WebP receipts up to 10 MiB are accepted; header signature checks are not a full image decoder or malware scanner.
- The exact-file fingerprint check is performed before contacting the provider; unknown/failed duplicate checks stop processing.
- The fixed OpenAI Responses endpoint receives one image and a fixed extraction instruction, not the client ID, practice chart of accounts, arbitrary prompts or tools. The request uses store=false and a 1,400-output-token ceiling, with a 45-second timeout and no retries or fallback. store=false does not itself guarantee zero provider retention; verify the applicable provider data controls.
- Strict schema and independent server validation reject missing or inconsistent gross/net/VAT amounts, unsupported currency, invalid dates, malformed responses and unexpected fields. A missing receipt date may remain null in a draft; posting still requires a valid date. Missing VAT is never silently replaced with zero.
- Confirmed results retain provider, model, response ID, source SHA-256 and approval reference alongside the extraction. Model confidence is advisory only.
- Existing source evidence is not automatically deleted after uncertain persistence. Storage, metadata, fingerprint and extraction writes are not one transaction; orphaned objects or incomplete records require reconciliation. Preflight duplicate checks do not guarantee that concurrent requests cannot race.
- Existing independent human review and post_receipt_review RPC remain separate. No AI tool or automatic journal posting is added.
- If extraction fails or is not configured, use the document library to retain evidence without AI.

## Acceptance gates

Run repository CI (including Deno check and mocked provider contract tests). In an approved isolated practice, verify provider configuration with synthetic non-client sample receipts, invalid images, absent VAT, rate-limit failures, duplicate uploads, scope changes and uncertain writes; test actual storage permissions and the independent review procedure. Verify the provider's data handling and cost policy before using real financial documents. Record live tests separately from source/unit tests.

This build does not configure a secret, call an external model, migrate existing extracted data, enable PDF/prior-account extraction, or deploy to production.

References: https://platform.openai.com/docs/guides/images-vision ; https://platform.openai.com/docs/guides/structured-outputs ; https://platform.openai.com/docs/guides/your-data
