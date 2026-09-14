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

  it('carries a selected pre-anchor expense into later balances', () => {
    const projectionStart = getProjectionStartDate('2026-09-01', '2026-09-14')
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
    )

    expect(result.txs.map((transaction) => transaction.id)).toContain('rebalancing-2026-09-13')
    expect(result.days.find((day) => day.date === '2026-09-14')?.personal).toBe(700)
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