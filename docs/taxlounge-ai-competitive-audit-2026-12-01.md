# TaxLounge — AI, integration and product audit (1 December 2026)

Scope: targeted source review and public product descriptions; no authenticated competitor trials, production test, exhaustive repository scan or new paid provider requests.

## Reference implementations
- Xero Agent Toolkit (https://github.com/XeroAPI/xero-agent-toolkit): specialised agents and Xero MCP. Use its separation of invoice/contact tools as a reference, not a permission grant.
- OpenAI Agents JS SDK (https://openai.github.io/openai-agents-js/guides/mcp/): hosted and streamable HTTP tools; approved, least-privilege connections only. Evaluate Claude and Gemini adapters separately against the same typed schema and golden dataset. No silent cross-provider fallback.
- Bigcapital (https://github.com/bigcapitalhq/bigcapital): double-entry, invoicing, receivables/payables and financial reporting patterns. AGPL; do not copy incompatible code into this product.
- UK suite: Capium, TaxCalc, IRIS, CCH iFirm, BrightTax, Nomi; practice workflow: Karbon, BrightManager, TaxDome; evidence: Dext, Hubdoc, AutoEntry; revenue: Ignition, GoProposal. See previous competitive audit for links and targets.

## Code truth and release gates
- Main includes scoped accounts review, payroll/pension views, tax preparation, permission-aware navigation, manual bank entries and individual category review. Live tax recognition, posted journal correctness and tenant/client RLS require target-environment evidence.
- PR 50: reviewed GBP statement import and adjacent balance checks; blocked on dependency audit. PR 51: read-only posted invoice exact amount/date candidates; not allocation. Both must pass current CI and merge in that order.
- This change: deterministic review signals on loaded filtered bank rows (duplicate candidates, missing category/journal reference, invalid amount); no remote model invocation or persisted decision. Never infer a full reconciliation or remove a duplicate from these signals.
- ai-categorise and ai-intelligence still call Lovable gateway. General intelligence includes task, anomaly and churn suggestions; revenue and utilisation use local aggregates with capped source data and assumptions. No claim of complete coverage or reliable forecast.
- Receipt/PDF OCR has separate approved OpenAI binding and human review. General provider approval must not inherit receipt consent. Omniqora bridge is shadow-mode, not confirmation of a live worker. Open Banking remains manual/mock; HMRC and Companies House setup do not establish regulatory acceptance.

## Target architecture
1. Deterministic calculations and scoped database reads first. Use models only for advisory explanations, extraction and candidate ranking where validated. Explicit capability and tenant provider approval, allowlisted model/endpoint, structured output and bounded context, time and budget. No automatic fallback.
2. Agent tool registry: read-only search for client, evidence and ledger records; propose draft only as a separate operation; require authorised human review and independent approval for posting, allocation and filing. Use narrow OAuth permissions, per-tenant tokens, audit events and idempotency keys. No arbitrary SQL, URLs, shell or model-selected credentials.
3. Provider rollout: evaluate OpenAI Responses, Anthropic Messages and Gemini structured output on anonymised accounting fixtures before activation. Xero/QuickBooks/Sage bank and bookkeeping connectors, Stripe/GoCardless and approved regulator endpoints require separate sandbox and production acceptance. Do not connect unknown third-party MCP servers.
4. Desktop: expandable navigation, client scope, work queue, evidence inspector and keyboard review. Tablet: responsive columns and existing More drawer. Mobile: primary navigation, single-column cards, touch controls and no inaccessible horizontal action rows. Client: documents, messages, invoice payments and signatures. Practice owner: WIP/capacity/margins; superadmin: isolated tenant operations and subscription status; Academy: durable training progress only after RLS and role tests.
5. Performance: bounded queries, explicit exact counts or truncation disclosure, indexed access by tenant/client/date, lazy route loading and stable cache identity. Avoid silent partial totals. Measure real 360/390/768/1024/1440 widths, keyboard, zoom and web vitals using authenticated fixture tenants.

## Priority
P0 dependency audit and live isolation; P7 statement/ledger allocation and atomic posting; P8 evidence extraction quality and provenance; P9 verified revenue and profitability; P10 portal journeys; P11/P12 independent providers and supervised MCP; P13 persistent Academy; P14 subscriptions/superadmin; P15 accurate forecasting; P16 production acceptance. No live provider calls or Lovable credits in this implementation.
