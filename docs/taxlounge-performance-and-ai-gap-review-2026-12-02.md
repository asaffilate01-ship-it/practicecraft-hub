# TaxLounge performance and AI gap review — 2026-12-02

## Evidence and decisions
- Karbon (https://karbonhq.com/en-gb/pricing): time budgets, capacity planning, recurring billing, private work, permissions and custom reporting benchmark.
- TaxDome (https://help.taxdome.com/article/1339-reporting-basic-overview and https://taxdome.com/en-gb/firm-management): invoice/time/job analytics, configurable reports and mobile workflows benchmark.
- OpenAI Agents JS (https://github.com/openai/openai-agents-js and https://openai.github.io/openai-agents-js/guides/mcp/): tools, explicit approvals, tracing and guardrails reference. No new agent package or external server connected in this change.
- Previous benchmark and architecture in docs/taxlounge-ai-competitive-audit-2026-12-01.md remains relevant.

## Source findings
Reports previously divided pounds by 100, mixed staff-cost pence with invoice pounds, queried nonexistent hourly_rate_pence and service_id fields, silently ignored query errors and truncated data, and invented cost assumptions and forecast values. New overview requires reports and corresponding billing/time workspace entitlement, explicit tenant/client scope, bounded date range and exact row counts. Reports use net fees, gross invoices, recorded receipts, debt aging and rated time. Receipts are current recorded amounts for invoices issued in the window, not dated cash flows; time value is not actual revenue, WIP or profit. Old report tabs are withheld pending verified source coverage; underlying components remain in the repository. TimeRecording itself still needs timer, query scope and input validation fixes.

## Cross-device acceptance (not yet executed)
Mobile 360/390: single-column metrics, labeled date controls, no horizontal scroll, touch targets. Tablet 768: two columns, accessible existing More drawer. Desktop 1440: four-column metrics and clear drill-through. Keyboard, 200% zoom, focus visibility, error/empty/loading states, client/role switch, no stale tenant data. Browser tests and measured performance are required separately from advisory source audit. Do not claim native app or deployed acceptance.

## Next engineering priorities
1. Payment and invoice atomicity, signed webhook replay/audit integrity, sandbox and production settlement; no test charges from this audit.
2. Time recording (scoped own-entry timer, duration/rate validation), real fee allocations and write-offs, staff costs and capacity. Replace legacy WIP/deadline/fee-recovery panels with tested reports.
3. Portal documents, signatures and payment status: role-scoped end-to-end acceptance.
4. Independent provider adapter: explicit tenant consent and budget, allowlisted endpoint/model, structured results, anonymised fixtures for OpenAI/Claude/Gemini; no silent fallback. Local calculations first.
5. MCP: approved read-only accounting/evidence tools, authenticated least-privilege per tenant, no arbitrary SQL/URL, draft-only mutations, human approval and traceable execution. Validate real connectors before enablement.
6. Persistent Academy, subscriptions and superadmin isolation, privacy/retention, accessibility, performance budgets and production acceptance.

No Lovable credits, live provider requests or production database changes.
