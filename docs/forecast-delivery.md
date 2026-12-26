# Cashflow delivery plan

Use synthetic plans. Do not write to a customer plan to test a change. Run the existing suite first. In each stage, reproduce unexpected behaviour with a fixture, isolate the cause, make the smallest correction and rerun the cumulative tests before starting the next stage. Review the diff before release.

| Stage | Deliverable | Repeatable exit checks |
|---|---|---|
| 1 | Review several planned payments and budget entries, match estimates to postings, preview balances and support undo | Save or cancel a mixed batch. Check one occurrence vs future payments across month boundaries, equal postings, duplicate matches and backup round trips. |
| 2 | Preserve the full scheduled cash movement | Reverse same-day ordering, check the investment ledger and cash totals, and guard against duplicate allowance deductions. |
| 3 | Show each account’s remaining cushion before payday | Check tomorrow, missing or irregular pay, stale coverage, a negative Personal balance hidden by Shared, and a positive cash reserve. |
| 4 | Compare a purchase, delayed income or moved transfer | Check both sides of transfers, payments after the cut-off, unchanged inputs and reset. |
| 5 | Verify saved data and offer rollback | Read back from the server. Check failure, competing edits, partial responses, undo and older backups. |
| 6 | Compare frozen forecasts with confirmed outcomes | Exclude gaps, avoid hindsight, show errors, false alarms and missed shortfalls. Keep financial values out of analytics. |
| 7 | Put five decisions on the homepage | Test available cash, lowest date, causes, alternatives and goal progress. Include mobile and desktop, empty and stale plans, regression tests and production health. |

A staged change updates only the planner. The planner never issues a bank instruction. No production data migration is planned.

## Repeatable checks

Install the root and API lockfiles with `npm ci` and `npm ci --prefix api`. Run `npm test` and `npx tsc --noEmit`. Run `npm run build` for the production bundle, compiled Functions, access checks, transactional save tests and planner regression suite. The database and browser fixtures use synthetic data. No Azure credentials are needed for these tests.

| Completed stage | Cumulative frontend tests | Result |
|---|---:|---|
| Baseline | 28 | Captured existing simulator, ledger, goals and sync behavior |
| Review | 36 | Drafts, matching, cancellation, save and undo passed |
| Scheduled payments | 38 | Removed the silent investment cap and allocated each cent of actuals once |
| Payday | 42 | Personal and Shared stayed separate through the day before pay |
| Scenarios | 48 | Moving a transfer changed the interim balance and preserved the final deposit |
| Verified saves | 55 | Fresh reads, interruption, conflicts, backup review and rollback passed |
| Accuracy | 60 | Frozen weeks and separately confirmed daily closes passed |
| Homepage and retest | 77 | Synthetic user journeys at 360 and 1280 CSS pixel settings, error cases and administrator event isolation passed |

The Functions suite also passed 13 access and privacy checks and six transactional save checks. The DOM tests simulate viewport inputs and chart sizes. They do not measure device-specific CSS layout.

## Findings from the retest

- A prior allowance could consume an actual only when its due date was visible. The allocation pass now includes earlier overlapping rules without replaying them against opening cash.
- The spending calculation used to forget expected credits before the selected start. It now carries their uncertainty forward. Choosing a later payday moves the next salary inside the preview only.
- Changing the recurrence of a rule with exceptions could generate two occurrences. The editor now blocks that schedule change while exceptions exist.
- After an unsuccessful first read, an ordinary edit could have fallen back to an unconditional write. Failed loads now block that edit. Writes use the previous server value, then read the result without the cache. Batch conflicts preserve the newer version. Undo is session-only and requires a matching plan.
- Initial hydration previously resembled multiple administrator edits. A successful load emits one event. The existing administrator-only log receives event names, without balances, labels or forecast values.

## Using the new views

Set a payday if the salary label is unrecognised. The fallback covers 30 days. The two cash cards share a nonnegative reserve and exclude borrowing and identifiable uncertain income from extra spending room. Posting dates and income labels alone cannot establish completeness. Check the last posting before using a projection. The chart range is independent of previews.

In Forecast accuracy, save the next seven days before they begin. Once the week ends, enter or check seven bank closing balances for each account and indicate any change in the plan. Comparisons are private, prospective and voluntary. No past accuracy is inferred from a current plan. Sign-off requires real observations before drawing conclusions about improved finances.

## Chart and Insights follow-up

The default screen opens on the projection. Tap a point or use the day picker and arrows to check the selected closing balances without writing a date range. Insights contains payday guidance, the separately labelled scenario without pending income, goal progress, comparison tools, the annual outlook and forecast accuracy. Planned retains multi-entry review.

Administrator activity history records `balance_day_checked` for a selection or a pause of at least 650 ms on a day. Rapid checks count together until ten seconds of inactivity. `insights_opened` records opening the tab. Neither event carries the day, balances or transaction details. Previous activity logs cannot establish how often someone checked a day on the chart.
