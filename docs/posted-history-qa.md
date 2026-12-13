# Posted history and forecast QA

- Use integer cents in the ledger. Imported bank one-offs use a bank-prefixed ID or a bank source. One stable ID represents one entry, including a transfer with both account legs. Never deduplicate on just date and amount.
- The opening anchor precedes that day's activity. Reconstruct prior balances using the whole interval to the anchor. Account Flow includes the transfer legs, while external totals exclude internal movements. Bank cash covers Personal and Shared only.
- Posted debits feed Budgets directly. Preserve uncertain categories, card settlements, broker movements and refunds. Overlapping manual entries are retained for review. The optional retail scenario replaces the relevant allowances in the selected forecast window.
- Version 3 JSON includes balancesStart, dateRange, uiPrefs and budgetActuals. Version 2 restores leave those fields in place. Validate before applying, wait for sync, then reload. Use synthetic data for repeat imports and rollback tests.
- Run npm test, npx tsc --noEmit and npm run build. Verify the selected month, daily balances, external totals, transaction counts and mobile width. Exclude unrelated generated output from the commit.
