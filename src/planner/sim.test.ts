import { describe, expect, it } from 'vitest'
import { defaultSettings, getProjectionStartDate, isIsoDate } from './model'
import { simulate } from './sim'

describe('simulate', () => {
  it('ignores one-offs outside the simulation window', () => {
    const result = simulate(
      { personal: 100, shared: 0, invest: 0 },
      [
        {
          id: 'current-income',
          active: true,
          type: 'income',
          amount: 50,
          account: 'personal',
          label: 'Current income',
          start: '2026-09-15',
          recurrence: { kind: 'none' },
        },
      ],
      [
        {
          id: 'historical-expense',
          date: '2025-08-12',
          type: 'expense',
          amount: 10,
          account: 'personal',
          label: 'Historical expense',
        },
      ],
      new Date(2026, 8, 14),
      new Date(2026, 8, 16),
      defaultSettings,
    )

    expect(result.txs.map((transaction) => transaction.id)).toEqual(['current-income-2026-09-15'])
    expect(result.days.at(-1)?.personal).toBe(150)
  })

  it('reconstructs pre-anchor days for display without perturbing the anchor balance', () => {
    const balancesStart = '2026-09-14'
    const projectionStart = getProjectionStartDate('2026-09-01', balancesStart)
    const result = simulate(
      { personal: 1000, shared: 0, invest: 0 },
      [
        {
          id: 'rebalancing',
          active: true,
          type: 'expense',
          amount: 300,
          account: 'personal',
          label: 'Rebalancing',
          start: '2026-09-13',
          recurrence: { kind: 'none' },
        },
      ],
      [],
      new Date(projectionStart),
      new Date('2026-09-15'),
      defaultSettings,
      undefined,
      new Date(balancesStart),
    )

    expect(result.txs.map((transaction) => transaction.id)).toContain('rebalancing-2026-09-13')
    // Before the historical expense, the reconstructed balance is higher (1000 + 300 = 1300).
    expect(result.days.find((day) => day.date === '2026-09-01')?.personal).toBe(1300)
    // After the historical expense, the reconstructed trajectory matches the real balance (1000).
    expect(result.days.find((day) => day.date === '2026-09-13')?.personal).toBe(1000)
    // The anchor day itself uses the real current balance, unaffected by the pre-anchor expense.
    expect(result.days.find((day) => day.date === '2026-09-14')?.personal).toBe(1000)
  })

  it('keeps the anchor-day balance stable regardless of how far back the view window starts', () => {
    const balancesStart = '2026-09-15'
    const planned = [
      {
        id: 'weekly-groceries',
        active: true,
        type: 'expense' as const,
        amount: 50,
        account: 'personal' as const,
        label: 'Groceries',
        start: '2026-08-01',
        recurrence: { kind: 'weekly' as const, dayOfWeek: 0 },
      },
    ]
    const accounts = { personal: 500, shared: 0, invest: 0 }

    const nearWindow = simulate(
      accounts,
      planned,
      [],
      new Date('2026-09-13'),
      new Date('2026-09-16'),
      defaultSettings,
      undefined,
      new Date(balancesStart),
    )
    const farWindow = simulate(
      accounts,
      planned,
      [],
      new Date('2026-09-06'),
      new Date('2026-09-16'),
      defaultSettings,
      undefined,
      new Date(balancesStart),
    )

    expect(nearWindow.days.find((day) => day.date === balancesStart)?.personal).toBe(
      farWindow.days.find((day) => day.date === balancesStart)?.personal
    )
  })
})

describe('isIsoDate', () => {
  it('accepts calendar dates and rejects malformed or impossible dates', () => {
    expect(isIsoDate('2026-09-14')).toBe(true)
    expect(isIsoDate('2026-02-29')).toBe(false)
    expect(isIsoDate('09/14/2026')).toBe(false)
    expect(isIsoDate('')).toBe(false)
  })
})

describe('getProjectionStartDate', () => {
  it('retains the balance anchor for a later selected range', () => {
    expect(getProjectionStartDate('2026-10-01', '2026-09-14')).toBe('2026-09-14')
  })
})