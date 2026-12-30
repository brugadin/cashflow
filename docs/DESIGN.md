# Checking a balance on a phone

## Preserve the existing interaction

[Planner](../src/planner/Planner.tsx) opens on the projection. Keep the graph above the planner views. [BalanceChart](../src/planner/BalanceChart.tsx) lets the user tap a point, enter a date or move one day at a time. Show both closing balances for that date even after the pointer leaves the chart.

Keep explanations and scenarios in Insights. [PaydayPanel](../src/planner/PaydayPanel.tsx) separates the scheduled low from the low if pending income is late. Include the account, amount, date, reserve and relevant payment when explaining a gap. Show the opening date and last posting, with a warning for stale data. Previewing a change must leave the saved schedule intact.

## Acceptance checks

Use a 360 CSS pixel viewport and desktop. Repeat the date selection by touch and keyboard. Confirm readable labels for negative amounts, no page-wide horizontal scroll, and no dependence on colour or hover. Check the first and last day controls.

For a reproducible example use the fictional [payday fixture](../src/planner/payday.test.ts) on 18 January 2027, a €50 reserve and a €300 manual income on 20 January. Change only the receipt label between runs.

| Receipt label | Scheduled low | Low excluding pending income | Gap to reserve without pending income | Extra spending room |
|---|---:|---:|---:|---:|
| Expected repayment | €180 | −€120 | €170 | €0 |
| Repayment received | €180 | €180 | €0 | €130 |

Both Personal lows occur on 24 January. Shared stays at €310 with €260 available. The pending case should explain why a positive scheduled balance leaves nothing to spend. For example, “The €180 forecast includes €300 you’re waiting for. Without it, Personal falls to −€120 on 24 January. You need €170 to keep €50 in the account.”
