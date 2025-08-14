# Recurring Transaction Fix - Summary

## Issue Identified
Past expenses and additions were not being accounted for in the cashflow graph. Specifically:
- Starting balance: -525 EUR on August 7, 2025 (Thursday)
- Expected balance: -700 EUR on August 10, 2025 (Sunday)  
- Missing: Groceries expense of 175 EUR that should occur on August 10, 2025

## Root Cause
The `expandPlanned` function in `src/planner/sim.ts` was using the simulation window start date instead of the original planned transaction start date. This caused recurring transactions that started before the simulation window to be missed.

## Specific Problems
1. **Weekly transactions**: Started from `Math.max(p.start, simulationStart)` instead of `p.start`
2. **Monthly transactions**: Started from `simulationStart` instead of considering `p.start`
3. **Result**: Past recurring events were completely ignored

## Fix Applied
Modified all recurrence types in `expandPlanned` function:

### Weekly (Fixed)
```javascript
// Before: Started from Math.max(p.start, simulationStart) 
// After: Always start from p.start date
let d = new Date(p.start)
const wantDow = rec.dayOfWeek ?? 0
while (d.getDay() !== wantDow) d = addDays(d, 1)
while (d <= until) {
  push(d)
  d = addDays(d, 7)
}
```

### Monthly Fixed, EOM, LBD (Fixed)
```javascript
// Before: Started from simulationStart
// After: Start from planned start date, include past months
const planStart = new Date(p.start)
let iter = new Date(planStart.getFullYear(), planStart.getMonth(), 1)
while (iter <= until) {
  const d = new Date(iter.getFullYear(), iter.getMonth(), rec.day || 1)
  if (d >= planStart) { // Only include if after planned start
    push(d)
  }
  iter.setMonth(iter.getMonth() + 1, 1)
}
```

## Test Case Verification
- **Accounts**: personal = -525 EUR (loaded ✅)
- **Planned**: Groceries weekly on Sundays, starts 2025-08-10 (loaded ✅)
- **Expected**: August 10, 2025 balance = -525 - 175 = -700 EUR
- **Fix deployed**: August 14, 2025 ✅

## Production Testing
1. Visit: https://cashflow.brugadin.com
2. Set date range: August 7-14, 2025
3. Check balance on August 10, 2025
4. Should show -700 EUR (was showing -525 EUR before fix)

## Files Changed
- `src/planner/sim.ts`: Fixed expandPlanned function for all recurrence types
- Added comprehensive comments explaining the logic

## Impact
This fix ensures that all recurring transactions are properly calculated from their original start date, providing accurate balance projections that account for past recurring events within the simulation window.
