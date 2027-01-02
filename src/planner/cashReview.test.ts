import { describe, expect, it } from 'vitest'
import type { Plan } from './changes'
import { isPosted, ledger, uniqueEntries } from './ledger'
import { defaultSettings, type OneOff } from './model'
import { paydaySummary } from './payday'

const anchor = '2027-01-18'
const credit: OneOff = {
  id: 'bank-pending-01', date: '2027-01-20', source: 'estimate',
  type: 'income', amount: 300, label: 'Expected repayment', account: 'personal',
}
const purchase: OneOff = {
  id: 'card:1', date: '2027-01-19', account: 'personal', source: 'bank',
  type: 'expense', label: 'Corner shop', amount: 12.75,
}

function room(entry: OneOff) {
  const plan: Plan = {
    settings: defaultSettings, anchor, accounts: { personal: 620, shared: 310 },
    planned: [], budgetActuals: [],
    oneOffs: [
      { ...purchase, amount: 80 },
      { id: 'transfer', type: 'transfer', amount: 200, label: 'Household', source: 'scheduled',
        date: '2027-01-21', from: 'personal', to: 'shared' },
      { ...purchase, id: 'bill', date: '2027-01-22', source: 'scheduled', amount: 420 },
      { ...purchase, id: 'travel', date: '2027-01-24', source: 'scheduled', amount: 40 },
      entry,
    ],
  }
  return paydaySummary(plan, anchor, '2027-01-25', 50).accounts
}

describe('Cash account status and replay', () => {
  it('keeps an estimated repayment out of spending room even with a bank-prefixed ID', () => {
    const [personal, shared] = room(credit)
    expect(personal).toMatchObject({ amount: 180, cautiousLow: -120, unconfirmed: 300, available: 0 })
    expect(shared.available).toBe(260)
    const amounts = (t: OneOff) => room(t).map(({ amount, available, cautiousLow, unconfirmed }) =>
      ({ amount, available, cautiousLow, unconfirmed }))
    expect(amounts(credit)).toEqual(amounts({ ...credit, id: 'repayment' }))
  })

  it('recognises posted funds and preserves legacy imports without a source', () => {
    const [personal, shared] = room({ ...credit, source: 'bank' })
    expect(personal).toMatchObject({ amount: 180, unconfirmed: 0, available: 130 })
    expect(shared.available).toBe(260)
    expect(isPosted({ ...credit, id: 'bank26-legacy', source: undefined })).toBe(true)
    expect(isPosted({ ...credit, id: 'other', source: undefined })).toBe(false)
  })

  it('uses the explicit source for manual and scheduled rows', () => {
    expect(isPosted({ ...credit, source: 'scheduled' })).toBe(false)
    expect(isPosted({ ...credit, source: 'manual' })).toBe(false)
  })

  it('counts the same posting once when a page omits an empty field or changes field order', () => {
    const replay = Object.fromEntries(Object.entries(purchase).reverse()) as OneOff
    const once = ledger([purchase], [], [], anchor)
    for (const pair of [[purchase, replay], [replay, purchase]]) {
      expect(ledger(pair, [], [], anchor)).toEqual(once)
    }
    expect(uniqueEntries([purchase, { ...replay, treatment: undefined }])).toHaveLength(1)
  })

  it('still rejects conflicting amounts, account, category or source in either order', () => {
    for (const change of [{ amount: 12.76 }, { account: 'shared' }, { budgetCategory: 'Groceries' },
      { source: 'estimate' as const }]) {
      const other = { ...purchase, ...change }
      for (const pair of [[purchase, other], [other, purchase]]) {
        expect(() => ledger(pair, [], [], anchor)).toThrow(/conflicting entry ID/i)
      }
    }
  })
})
