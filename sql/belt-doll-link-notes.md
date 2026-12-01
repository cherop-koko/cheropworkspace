# Belt-cover / doll stock linkage

Approved 2026-12-02: 25 cover-to-doll pairs, one doll per cover. The four short-character variants (seven legacy product records) are excluded. `belt-doll-links.json` is the reviewed ID manifest; the transaction embeds the same mapping, verified by the test.

Flying Mori uses `prod_플라잉_모리L`: its actual displayed size is **XS**, despite the historical ID suffix. Flying Mongmo XS uses active `prod-1778748898489`, not the deleted duplicate. White Tomongi uses Tomongi S. No product is reactivated or reclassified by this change.

`apply_inventory_sales_v2` deducts the cover and linked doll inside its existing transaction and advisory/app-state locks. The original sales row and revenue remain cover-only. Each sale's `inventory_sale_sources.component` records the actual doll, channel and source lots. Pending doll quantities use the existing consent and review workflow. Both deductions roll back on shortage or stale confirmation.

Existing sales are not backfilled. Identical uploads and metadata-only edits do not deduct dolls. Quantity increases deduct only the increase; decreases restore at most the previously linked quantity, newest portions first. Moving a historic sale to a different channel preserves its unlinked portion. Product replacement restores the original linked doll before deducting the replacement. Cancellations restore the exact completed/free/pending/channel/reservation lots that were deducted.

## Validation

Install the pinned disposable test dependency outside the application:
`npm install --prefix /tmp/cherop-belt-tests @electric-sql/pglite@0.3.14`

Run `NODE_PATH=/tmp/cherop-belt-tests/node_modules node tests/belt-doll-stock.cjs` and the inventory-transactions, pending-shipments-runtime and stock-sales-runtime tests. These execute real PL/pgSQL in isolated PGlite and DOM/RPC mocks respectively. PGlite's single session does not prove simultaneous multi-connection locking; the established advisory/app-state lock order is unchanged.

The old `test-shipment-availability.sql` and `test-inventory-sales.sql` expect a hard shortage where the current V1 wrapper instead requires pending-stock consent. Both also fail against the unmodified production function. They are not reported as passing regressions; the new suite tests physical/channel/pending shortages, batch atomicity, retry, edits and cancellation under V2 semantics.

## Deployment and recovery

The pre-change function body was verified identical to `sql/apply-inventory-sales-v2.sql` at commit `94880bfcec75afb8d67743b6f78157ca0b76c2f9`. Its `pg_get_functiondef` MD5 was `e2d6f04736a8f1bac28b7e45ce81565a`. Keep a fresh definition/checksum before deployment and reject deployment if it has changed. Apply only the CREATE OR REPLACE FUNCTION statement, preserving current EXECUTE privileges. No table data, policies, grants or triggers need to change. Existing RLS/security issues are outside this change and remain unresolved.

Before applying, validate that every manifest product exists, each doll has exactly one inventory row, neither side is deleted, and the confirmed sizes still match. After applying, compare the deployed body and ACL, then verify shipment/retry/cancel with a short rollback-only transaction. Test fixtures must never survive COMMIT.

Do not restore the pre-link function once any linked shipments have been saved: it cannot restore their doll lots. To suspend new linkage safely, replace only the embedded mapping with `{}` while retaining the component-aware function and ledger. New cover shipments then have no new linkage; increases of already linked shipments remain blocked for review, and decreases/cancellations retain restoration. Never clear component ledgers, pending reviews or reservations, and never restore old table snapshots over later business activity.

Publish only the changed files against the latest main with a branch-head lease; preserve concurrent work. Code upload, DB migration, Pages deployment, DOM tests and actual browser verification are separate steps.
