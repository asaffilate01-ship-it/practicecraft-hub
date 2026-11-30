# TaxLounge competitive improvement programme — 30 November 2026

## Benchmarks (public feature documentation, not an acceptance test)
- Karbon https://karbonhq.com/ — work queues, team collaboration, AI agents, training academy and budgets.
- TaxDome https://taxdome.com/ — client app, revenue operations, client intake, agent workflows and MCP.
- TaxCalc https://www.taxcalc.com/ — UK statutory preparation and filing, AML, MTD, proposals and tax planning.
- ERPNext https://github.com/frappe/erpnext — double-entry and operational reporting; Midday https://github.com/midday-ai/midday — financial interaction patterns; Bigcapital https://github.com/bigcapitalhq/bigcapital — accounting architecture. Review licence obligations before reuse. No third-party source copied.
- OpenAI Agents SDK https://github.com/openai/openai-agents-js and Xero MCP https://github.com/XeroAPI/xero-mcp-server are candidates, not installed connectors.

## Delivery order and verification
1. P12: client-assignment RLS and cross-tenant negative tests across staff and portal, including storage. Prove deployed policy coverage before release.
2. P13: use existing evergreen/chalk brand tokens; keyboard-accessible staff/portal layouts, task-first navigation and compact mobile controls. Test 360/390/768/1440 widths, 200% zoom and real browser flows.
3. P14: staff academy starter shipped in this PR; next add tenant-scoped courses, assignments, assessment attempts and manager reporting via migrations. Require reviewed materials before claiming CPD. Agent gateway next: per-practice allowlisted provider and model, budget, consent, redacted traces, structured output validation, prompt injection resistance, restricted read tools and explicit approval of consequential writes. OpenAI, Anthropic and Gemini are candidate adapters, not live bindings. Never let a model directly post a journal, approve its own suggestion, submit a return or release funds.
4. P15: staged bank reconciliation; provider consent, refresh, provenance and deduplication, explicit reviewed matching and reversible posting.
5. P16: HMRC and Companies House test credentials and real acknowledgements; distinguish draft, queued, transmitted, accepted and rejected. Do not claim recognition without official evidence.
6. P17: time, fees, WIP, collections and margin reporting based on reconciled records, with incomplete-data indicators.
7. P18: client requests, portal messages, e-signature evidence and approval; accessible mobile uploads.
8. P19: MCP gateway with tenant-scoped OAuth, explicit tool allowlist and read-only pilot; assess Xero and QuickBooks separately; no arbitrary remote MCP endpoints or service-role access.
9. P20: staging RLS, migrations, actual provider tests, accessibility, resilience, rollback and independent production acceptance.

## Release boundaries
The Academy is an in-session learning feature, not a persistent LMS. No external AI or MCP calls, provider credentials, live Supabase migrations, production deployment or Lovable generation credits are part of this PR. Verify the target project and environment before deploying.
