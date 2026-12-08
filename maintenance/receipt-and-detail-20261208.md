# Workspace update — 2026-12-08

- Receipt schedule saves now check errors, verify the saved values, prevent duplicate clicks, and protect concurrent edits.
- Scheduled receipts support changing the product and quantity. Completed receipts allow metadata edits; changing already-applied stock requires inventory reconciliation.
- The manual detail-page library is now under 업무·프로젝트 → 상세페이지. Existing preview links, original files and archived entries are retained.
- The AI organization menu was removed. Meta and Instagram boards remain available.
- Inventory, receipts, shipments, purchase orders, production and QC views share the same exact-SKU image resolver. Ambiguous matches are left unassigned.
- Tests cover receipt write failures and retries, stale edits, detail-tab filters and navigation races, safe image URLs, and adjacent task/stock/production views.
- The full npm test run still fails at the preexisting management-runtime attendance-edit fixture. The same failure was reproduced on the preceding release.
- Published HTML/JS/CSS files match the reviewed source. Verification does not include employee sign-in or mobile-device acceptance testing.

Code release: 0f753c682d287d42cf2e737c4a4de6d1a88601e3.
