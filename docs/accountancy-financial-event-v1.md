# Financial connector pilot — V1 local preflight

This is a draft interoperability contract, not an authenticated endpoint. TaxLounge's ledger remains authoritative after server-side approval. Finvessa is the business-facing experience; TaxNuvia supplies separately consented referral proposals. No direct database sharing or live provider activation is permitted.

## Format

JSON array, 1–1000 events, at most 256 KiB, single source and opaque source account. Exact allowed fields: version (1), source (meal-deck, dishbee, unipathway, stockrelay, zoryn-pay, stripe, adyen, sumup), source_account, event_id, kind (sale, refund, processing-fee, settlement), accounting_date (YYYY-MM-DD), currency (GBP), gross_minor, net_minor, tax_minor (nonnegative safe integer pence, gross positive and net + tax = gross). Settlement tax is zero. Refunds use positive amounts and a distinct kind. Do not send personal data or tax credentials. This contract does not establish recognised product identifiers; confirm each registered mapping before activation.

## Mandatory receiving-side gates

- Authenticated scoped credentials and signed canonical envelopes, replay expiry, event ID scoped to source and account; map independently to an authorised legal entity and tenant.
- Persist original evidence/reference and payload fingerprint; duplicates are idempotent, conflicting duplicate payloads are quarantined. Atomic transaction, row policies, assignment checks and no service-role key in any browser.
- Reconcile partial payments, VAT rules, fees, liabilities, reversals and actual settlement records; never equate payouts with revenue. Authorised reviewer determines chart accounts and legal treatment. Post only balanced journal batches in open periods. Never infer taxable status from source amounts.
- Support retry/unknown outcomes, revocation, audit history, redacted operational logs, provider reconciliation and restoration tests.
- No automatic posting, payments, filings or data transfers from the local preflight. The file is parsed in browser memory only.

## Programme acceptance (P0–P16)

| Phase | Gate before production completion |
|---|---|
| P0 | Exact head CI, historical PR comparison and correct database access |
| P1 | Tenant/company/client roles, RLS and negative cross-tenant tests |
| P2 | Atomic journals, period locks, reversals and balanced postings |
| P3 | Evidence extraction, arithmetic, duplicate detection and authorised review |
| P4 | Provider consent, expiry/revocation and settlement reconciliation |
| P5 | Invoice/expense lifecycle, credit notes and approvals |
| P6 | Signed internal connector, independent legal entity mapping and replay tests |
| P7 | External provider sandbox and consent, scoped API and reconciliation |
| P8 | Tax calculations and actual regulatory acceptance evidence |
| P9 | Payroll, pensions and approval/submission controls |
| P10 | Practice onboarding, AML, deadlines and client billing |
| P11 | Explicit consent and idempotent marketplace referral proposal |
| P12 | Scoped MCP/AI tools, evaluation and no autonomous posting or filing |
| P13 | Rendered phone/tablet/desktop, PWA and native app checks |
| P14 | Entity and currency accounting, eliminations and forecast provenance |
| P15 | Developer scopes, versioned contract, white-label and billing entitlements |
| P16 | Restore drill, operational acceptance, privacy/security and release evidence |

P6 local preflight is a foundation only, not a completed connector. Live Finvessa, TaxLounge and TaxNuvia database access and provider credentials must be supplied through approved project-scoped connections; do not use Dishbee's database as a substitute.
