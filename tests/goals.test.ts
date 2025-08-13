import { describe, it, expect } from 'vitest'
import { monthsUntil, requiredMonthly, estimateEta, isOnTrack, clampBorrowAmount, computeCurrentBalance, type Goal } from '../src/lib/goals'

const today = '2025-08-10'

describe('goals helpers', () => {
  const baseGoal: Goal = {
    id: 'g1', name: 'Trip', targetAmount: 1200, startingBalance: 200, priority: 3, accountId: 'dr_resort', allowBorrowFrom: true,
    autoContribution: { amount: 200, cadence: 'monthly', day: 27 }, targetDate: '2026-02-27'
  }
  const accounts = { personal: 0, dr_resort: 250 } as any

  it('monthsUntil counts months, non-negative', () => {
    expect(monthsUntil('2025-01-10', '2025-03-09')).toBe(1)
    expect(monthsUntil('2025-01-10', '2025-03-10')).toBe(2)
    expect(monthsUntil('2025-01-10', '2024-12-10')).toBe(0)
  })

  it('computeCurrentBalance prefers higher of goal.startingBalance and live account', () => {
    expect(computeCurrentBalance({ ...baseGoal, startingBalance: 100 }, accounts)).toBe(250)
    expect(computeCurrentBalance({ ...baseGoal, startingBalance: 400 }, accounts)).toBe(400)
  })

  it('requiredMonthly returns per-month need until targetDate', () => {
    const rm = requiredMonthly(baseGoal, today, accounts)
    expect(rm && rm > 0).toBe(true)
  })

  it('estimateEta estimates a finishing date with monthly contributions', () => {
    const eta = estimateEta(baseGoal, today, accounts)
    expect(eta).toMatch(/\d{4}-\d{2}-\d{2}/)
  })

  it('isOnTrack compares autoContribution vs required with tolerance', () => {
    const on = isOnTrack(baseGoal, today, accounts)
    expect(on).toBeTypeOf('boolean')
  })

  it('clampBorrowAmount caps borrow by balance and pct', () => {
    const amt = clampBorrowAmount(baseGoal, { dr_resort: 1000 } as any, 500)
    // default cap 30% of balance
    expect(amt).toBe(300)
    const amt2 = clampBorrowAmount({ ...baseGoal, borrowLimitPct: 0.5 }, { dr_resort: 1000 } as any, 800)
    expect(amt2).toBe(500)
  })
})
