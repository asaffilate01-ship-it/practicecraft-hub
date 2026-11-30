# TaxLounge competitor and integration audit — 30 November 2026

## Benchmark scope
Public feature descriptions, not authenticated competitor trials or certification.
- UK suite: Capium (https://www.capium.com/), TaxCalc (https://www.taxcalc.com/products/accounts-production), IRIS, CCH iFirm, BrightTax, Digita and Nomi. Target reconciled trial balance -> statutory accounts -> reviewed tax return -> authoritative acknowledgement.
- Workflow: Karbon (https://karbonhq.com/resources/accounting-project-management-software/), BrightManager, Engager, Pixie and Glide. Target recurring work, capacity, budgets, shared inbox and reminders.
- Client: TaxDome (https://taxdome.com/en-gb/client-portal), Canopy, Content Snare and Glasscubes. Target accessible portal, mobile upload, signatures and secure communications.
- Bookkeeping: Xero, QuickBooks, Sage, FreeAgent; Xero Hubdoc (https://www.xero.com/uk/partner-toolkit/switch-to-xero/start-using-hubdoc/) demonstrates evidence-to-ledger-to-bank flow. Dext and AutoEntry for document capture.
- Revenue: Ignition (https://www.ignitionapp.com/whats-new), GoProposal and Anchor. Target proposal -> engagement -> invoice -> confirmed payment -> reconciliation and margin.
- Working papers: Silverfin, TaxCalc, CCH. AI: Karbon (https://karbonhq.com/en-GB/feature/ai) and TaxDome. Target audited, evidence-backed suggestions and no automatic regulated decisions.

## Evidence and priority
- Main includes responsive operations and initial session-only Academy (PRs 40 and 41), accounting review migration (39). Merge is not production deployment.
- Integration hub now separates recorded status from actual capability, exposes authorised banking/billing workspace links, gates regulatory setup links via shared navigation, scopes cached health by user and tenant, and hides old positive health on failed fetch. GoCardless has no verified setup route here. This does not implement any new provider API.
- FactoryConnectionPanel is a shadow binding with explicit verification and aggregate brief requests; never infer a completed model run from queued state.
- Open Banking is explicitly mock consent/manual CSV. General AI has legacy Lovable calls; independent receipt/PDF extraction code requires approved provider setup.
- Priority P0: target project access, deployed RLS/storage and role/client assignment isolation. P1: production-like accounts, ledger, payroll, filing and payment journeys with test data and acknowledgements. P2: independent AI adapters, explicit consent and limited tool access. P3: shared inbox, capacity, recurring service schedules, WIP and profitability. P4: persistent academy and mobile portal.
- UX acceptance: use existing evergreen/chalk design tokens, shared workspace catalogue and clear loading/error/empty/partial states; test real 360,390,768,1024,1440 viewport layouts, keyboard, zoom, long labels and touch targets. No authenticated browser screenshots or live provider checks were performed in this audit.
