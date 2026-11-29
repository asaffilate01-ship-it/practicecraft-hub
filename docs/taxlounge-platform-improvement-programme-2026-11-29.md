# TaxLounge platform improvement programme — 29 November 2026

## Product outcome

One premium UK practice workspace, not independent feature islands. A client/job should carry its identity, accounting period, owner, deadline, evidence, decisions and exact next action between intake, bookkeeping, tax/accounts/payroll preparation, independent review, filing acknowledgement and billing. TaxLounge is not TaxNuvia or Finvessa. Retain the existing product/tenant authority boundaries and use only explicitly approved central services.

This is a targeted source and competitor audit, not an exhaustive live product test or certification. PR #36 has passed CI and merged at 373abf6. The accompanying navigation branch is a separate source change, pending its own CI and rendered acceptance.

## Benchmarks and competitive gaps

| Benchmark | What to learn | TaxLounge gap / next acceptance |
|---|---|---|
| TaxCalc Accounts Production and Engager | Linked bookkeeping import, statements, tax workpapers, jobs, deadlines, time and fees | Reusable mappings, period-close/reversal transactions, versioned statutory engines, iXBRL validation and actual provider acceptance |
| IRIS Elements | Connected CRM, onboarding, AML, compliance, communications and practice automation | Unified service enrolment and job templates, evidence-backed client onboarding, authenticated integration states |
| Karbon | Job ownership, team communications, scheduling, reminders and capacity | Named owner assignment, shared inbox, dependency-aware recurring jobs, actual message delivery and escalation logs |
| TaxDome | Multi-device portal, conditional organisers, signatures and document collection | Structured questionnaires, missing-evidence workflow, mobile client onboarding, verified signatures and notifications |
| Dext | Capture channels, statement extraction, categorisation and supervised reconciliation | Bank/supplier statements, document-first deterministic extraction, approved supplier rules, duplicate controls and full ledger handoff |
| Xero Partner Hub | Unified navigation, attention-based home, client insight, time and billing | Context-preserving module/record links, role-specific queue, connected fee/time metrics with real accounting records |
| BrightPay | Current-year payroll engine and cloud employer workflows | Full cumulative PAYE, director NI, statutory pay, pensions, reconciled YTD, FPS/EPS sandbox acceptance |

Official sources: https://www.taxcalc.com/products/accounts-production ; https://www.taxcalc.com/products/practice-management ; https://www.taxcalc.com/products/tax-and-accounts ; https://www.iris.co.uk/products/iris-elements/practice-management/ ; https://karbonhq.com/en-GB/solution/tax/ ; https://taxdome.com/en-gb/client-management ; https://dext.com/uk ; https://www.xero.com/uk/accountants-bookkeepers/partner-hub/practice-management/ ; https://payrollsupport.uk.brightsg.com/hc/en-gb/articles/37000841505937-FAQs-Feature-Comparison .

## P0–P13 backlog (release order is dependency-based, not number of UI screens)

- P0 identity and money integrity: database role/client assignment policies, transactional ledger post/reversal and immutable audit, period locks, idempotent imports, source version checks and negative cross-tenant tests. UI gates are not RLS.
- P1 intake/CRM: one active client workspace, service checklist, client-specific upload/request review, conditional organisers, notifications with delivery receipts, controlled archive rather than destructive deletion.
- P2 intelligence: approved receipt/PDF endpoints exist in code; provider activation remains outstanding. Add local text/table extraction, bank/supplier statement reconciliation, real page/bounding-box citations, document provenance, batch limits, evaluation corpus and reviewed mapping.
- P3 bookkeeping: connect confirmed supplier/invoice/receipt/bank evidence to a reviewed transaction, reconciliation difference, idempotent posting and reversible audit. Obtain real Xero/QuickBooks/FreeAgent sandbox contracts; no fake connections.
- P4 opening balances: reuse verified prior mapping, close residual profit/loss to explicit equity account, compare independent controls and apply only through transactional review. Current opening schedule is a preview.
- P5 working papers: client questionnaires, accountable review notes, outstanding decisions, document source/version links, sign-offs and handoff into the relevant period.
- P6 adjustments: extend reviewed depreciation, accruals/prepayments to stock, provisions, control reconciliations and planned reversals. Never let models invent entries or silently overwrite a prior adjustment.
- P7 financial reporting: deterministic signed statements, lead schedules, cash flow, comparative variance, drill-down to postings, complete disclosure and export. Add reporting framework versions and golden examples.
- P8 entity coverage: company/micro/charity/LLP/partnership/trust accounts with appropriate statutory templates, fund/partner treatment and consolidation where appropriate. Current specialist workpapers are preparation-only.
- P9 taxation: versioned CT and SA/MTD rules, supported reliefs and date/entity checks. Restricted CT estimate is not a certified tax return. Reconcile each case to official examples.
- P10 payroll: complete statutory engine or approved integration; earnings, pay frequency, cumulative YTD, directors, pension/loans, statutory pay, approval, payroll import, payslip release and RTI. Current bounded checks are not payroll certification.
- P11 independent approval: prepare, request review, return, resubmit, independently approve/lock and controlled reopen. Snapshots and audit evidence must be server-enforced; no self-approval or mutation of approved records.
- P12 submissions: authoritative HMRC and Companies House credentials, versioned XML/iXBRL test fixtures, sandbox response capture, distinguish queued/sent/acknowledged/accepted/rejected, retry and reconcile without duplicate filing. No production claims before regulator acceptance.
- P13 cross-device experience: consistent navigation and design tokens, accessible forms, 360/390/768/1024/1440 width and 200% zoom, actual role/entitlement/browser journeys, performance and error states.

## Current implementation round: workspace navigation and client/task continuity

Shared workspace catalogue for sidebar, command search and client shortcuts; desktop search and mobile client switcher; adaptive drawer below 1024 and compact rail at 1024–1199; existing mobile bottom navigation; identity-scoped in-memory client selection, retired historical unscoped session storage; exact task and request links beyond the bounded list; shared practice/client task workspace with list and board views, explicit statuses and scoped confirmed writes; client records and activity sources scoped to tenant/user and permitted modules. Routine client deletion and legacy task hard deletion are not offered here. Use archive/cancel, with privacy/retention erasure handled separately. The older bulk messaging/task panel and drag-only status interaction are not part of the new task surface: rebuild permissioned batch jobs and optional drag/drop only with explicit preview and audit. Existing financial sub-tabs lead to dedicated workspaces; not all target modules have been re-audited for complete client-context handling. No assertion that every route, entitlement or RLS policy is now secure.

## Design and usability acceptance

Keep chalk/evergreen/olive design system; use information hierarchy, coherent spacing, clear labels, native dialogs, readable money/amounts and mobile touch targets. Desktop: dense navigation and review panes. Tablet: drawer or icon rail; no squeezed 240px sidebar beside a large table. Mobile: bottom shortcuts, one search dialog, client switcher, stacked rows, deliberate table scrolling and visible actions. Avoid fake dashboard metrics, decoration and disconnected prototype views. Test keyboard focus, Escape and Tab, back/forward navigation, signed-out account changes, long client names, browser zoom, reduced motion and failed queries. Design source audit is not browser QA.

## GitHub references and adoption approach

- https://github.com/frappe/erpnext and https://docs.frappe.io/erpnext/immutable-ledger-in-erpnext — learn from append-only posted transactions and traceable reversals, not import a foreign statutory engine.
- https://github.com/docling-project/docling — benchmark local PDF/table conversion and source geometry against vision extraction before normalisation.
- https://github.com/paperless-ngx/paperless-ngx — study document index, intake and audit workflow. Do not assume its permissions model matches practice/client isolation.
- https://github.com/modelcontextprotocol/typescript-sdk — evaluate the documented SDK release and auth/transport compatibility; expose narrow server-owned tools, not raw SQL or unrestricted storage.
- https://github.com/openai/openai-agents-js and https://openai.github.io/openai-agents-js/ — evaluate typed orchestration, tracing, guardrails, human approval. Check Zod/runtime compatibility before adding dependencies.
- https://github.com/microsoft/playwright — plan real browser coverage; pin compatible versions and add independent visual and accessibility checks.
- https://github.com/Leonxlnx/taste-skill and https://github.com/pbakaus/impeccable — audit and improve existing design system, not copy marketing-page compositions into financial screens.

No third-party code has been copied or packages installed from these references; check licenses, transitive dependencies, compatibility, maintenance and security before adoption. This is a shortlist, not a review of thousands of repos.

## GenAI, model routing and agentic architecture

Deterministic money, accounting, tax, payroll, permissions and regulator state stay outside LLMs. Adopt staged processing: authorised input -> local document extraction with page/cell coordinates -> structured typed extraction -> deterministic arithmetic, period and scope validation -> exception queue -> named human review -> audited server transaction. A model may suggest, explain, classify, retrieve evidence or draft communications; it cannot approve, post, pay, file or change tenant access.

Model families to benchmark with synthetic labelled UK evidence: approved OpenAI vision/structured-output models (existing server binding), Gemini Flash-class for bounded high-volume extraction and Pro-class for difficult layouts, Claude vision for complex statements and reasoned review questions, and local Docling/OCR for document layout and extraction when external processing is unnecessary. Candidate selection is based on measured field accuracy, sign/unit/period error rate, page-reference fidelity, abstention, cost/latency and data handling, not a model ranking. No implicit provider fallback. Version-pin the selected model, prompt, schema and rule set, and test against a golden corpus before cutover. Provider references: https://platform.openai.com/docs/guides/structured-outputs ; https://ai.google.dev/gemini-api/docs/document-processing ; https://platform.claude.com/docs/en/build-with-claude/pdf-support .

Proposed server-owned specialist agents:
- Evidence intake: detect missing documents, suggest classification, create draft requests.
- Bookkeeping: suggest supplier mapping and bank reconciliation with exact source links.
- Accounts: flag unexplained movements and propose review questions, not entries.
- Tax/payroll: retrieve applicable versioned rules and run deterministic checks; no invented liability or approval.
- Practice operations: propose workload/priority changes, draft reminder text and schedule tasks after authorised confirmation.
- Quality reviewer: compare source and output, detect inconsistent periods and route uncertain results to staff.

Use existing Omniqora bridge in advisory/shadow mode until central product mapping, per-practice consent, metering and permitted tool contracts are verified. Candidate MCP tools: list_authorised_clients (bounded), list_work_items, get_document_metadata, get_approved_evidence_excerpt, get_period_readiness, validate_draft, draft_document_request, prepare_review_question. Use authentication, tenant/client scope, server-side entitlement and permission checks, schema-bound arguments/results, redacted traces, rate/budget limits and human approval; prohibit raw query execution, arbitrary file reads, unrestricted network, credential reads, direct journal writes and filing/payment endpoints. Store provenance, idempotency key, tool version, evidence IDs, run/approval state and costs. No autonomous loop or MCP server is enabled by this UX PR.

## Release evidence

Track commit, PR, CI typecheck/unit/build/security, migration/RLS tests, browser roles/viewports and provider sandbox tests separately. Correct failures before merging; a green CI run does not prove production deployment, regulatory recognition or extraction accuracy. No Lovable credits or live third-party processing are required for this branch.
