/** Display names and planned capabilities only; these are not central product keys or enabled connectors. */
export const portfolioConnections = [
  { key: "taxnuvia", name: "TaxNuvia", purpose: "Qualified accountant enquiries and client onboarding", direction: "Inbound lead proposal", requirements: ["Confirm the approved marketplace and practice identifiers.", "Verify signed, consented, tenant-scoped lead delivery and deduplication.", "Create a reviewable lead, not an automatically accepted client."] },
  { key: "dokuvera", name: "Dokuvera", purpose: "Evidence and document verification", direction: "Authorised document reference", requirements: ["Confirm document ownership, client consent and approved retention.", "Use expiring scoped references and immutable evidence versions.", "Validate revocation and document access denial across clients."] },
  { key: "formationgenie", name: "FormationGenie", purpose: "Company formation and secretarial case handoff", direction: "Case draft and status receipt", requirements: ["Confirm company identity, delegated authority and registered product mapping.", "Require review of each proposed handoff and distinct filing authority.", "Test duplicate delivery, rejection and acknowledgement." ] },
  { key: "omniqora", name: "Omniqora", purpose: "AI, MCP and specialist review capabilities", direction: "Tenant-approved capability request", requirements: ["Confirm central registration of the ACCOUNTANCY product.", "Approve capability allowlists, model provenance and cost limits.", "Prevent cross-tenant retrieval and autonomous posting or filing."] },
  { key: "skillfinch", name: "SkillFinch", purpose: "Staff learning and professional development", direction: "Consented training enrolment proposal", requirements: ["Confirm training catalogue, staff consent and product mapping.", "Share only necessary enrolment information after approval.", "Verify completion evidence, correction and revocation."] },
  { key: "finvessa", name: "Finvessa", purpose: "Authorised financial-data exchange", direction: "Read-only import proposal", requirements: ["Confirm lawful basis, provider authority and separate product entitlements.", "Approve data scope, currency, source and period.", "Reconcile duplicates before any accounting entry."] },
  { key: "dishbee", name: "DishBee / MealDeck", purpose: "Merchant sales, fees and settlement evidence", direction: "Read-only accounting export proposal", requirements: ["Confirm merchant authorisation and independent product tenants.", "Reconcile gross sales, VAT, fees, refunds and payouts separately.", "Retain source evidence, stable references and reviewer approval."] },
  { key: "gabley", name: "Gabley / Craftvaro", purpose: "Landlord and contractor accounting evidence", direction: "Client-approved evidence proposal", requirements: ["Confirm which product and client own the records.", "Verify document, invoice and contract scope before access.", "Retain references, approvals and cancellation evidence."] },
] as const;
export type PortfolioConnectionKey = typeof portfolioConnections[number]["key"];
export function portfolioConnectionChecklist(key: string): string | null {
  const item = portfolioConnections.find(connection => connection.key === key);
  if (!item) return null;
  return [
    "TaxLounge — proposed portfolio connection",
    "Provider: " + item.name,
    "Purpose: " + item.purpose,
    "Direction: " + item.direction,
    "Status: Planning only — connection not verified or enabled",
    "",
    "Before any activation:",
    ...item.requirements.map((requirement, index) => (index + 1) + ". " + requirement),
    "4. Confirm an authenticated versioned API contract, least-privilege scopes, encrypted credentials, signed webhooks and idempotency.",
    "5. Test tenant/client isolation, revocation, expiry, failure recovery, audit trail and rollback.",
    "",
    "No credentials, client data, purchase, entitlement or external transfer are included in this checklist.",
  ].join("\n");
}
