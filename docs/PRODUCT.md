# Personal and Shared cash

The planner should answer three questions. What will each account hold on a selected day? Which payment could take it below its reserve? How much can I spend before payday if an expected receipt is late?

## Current calculation rules

- [Payday](../src/planner/payday.ts) evaluates Personal and Shared independently through the day before payday. A positive Shared balance cannot cover a shortfall in Personal without an explicit transfer.
- Extra spending room uses the lowest of opening cash and daily closes after withholding uncertain income, including earlier pending credits. Subtract the account reserve and floor the result at zero. Show any remaining gap separately. A credit arriving later today cannot raise opening cash.
- A provisional salary **date** alone does not make the salary amount uncertain. A posted receipt can have an unknown purpose. Keep posting status distinct from categorisation.
- The [ledger](../src/planner/ledger.ts) uses stable entry IDs. Exact replays collapse, conflicting versions of the same ID fail, and distinct IDs with identical amounts survive. A Personal-to-Shared transfer changes each balance once and preserves combined cash. A card settlement affects cash but is excluded from purchase totals.

## Acceptance for a future sandbox import

Use synthetic accounts only. Replay an overlapping batch and compare the daily balances, spending totals, reserve gaps and available amounts to the first successful result, in cents. Retry an interrupted page and verify no entries were lost or counted twice. Match pending and booked versions of a receipt once. Hold ambiguous matches for review.

Keep the existing plan intact while testing. Live bank access, payments and investment automation are outside this work. See the [display checks](DESIGN.md) and [access boundaries](SECURITY.md).
