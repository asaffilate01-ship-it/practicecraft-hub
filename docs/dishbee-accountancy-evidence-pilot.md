# Dishbee → TaxLounge: manual statement evidence pilot

Source: Dishbee Helper main, src/routes/hive.finance.tsx and src/lib/hive-statement-export.ts. The source exports calculated vendor allocations, commission, recorded refunds, calculated net, separate brand fees, period and scope. It explicitly does not confirm bank payouts. Do not turn these rows into sales, refund or settlement transactions and do not infer VAT from them.

Workflow: authorised Dishbee user reviews and downloads existing CSV; authorised TaxLounge user opens Connections & readiness → Dishbee statement evidence review; validates bounded quoted CSV, source scope, amount arithmetic and repeated/overlapping periods. The file stays in browser memory. A format pass does not authenticate the file. No external request, persistence, company mapping or accounting journal is created. Obtain the correct legal entity's source documents and bank settlement records independently.

Next gates: verified registered product mapping, independent company authority, consent, signed source transaction events (not period calculations), VAT evidence, duplicate detection across batches, server-side approval and atomic ledger posting. No production migration or provider activation.
