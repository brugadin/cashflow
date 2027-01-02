import { describe, expect, it } from 'vitest'
import { project, type Plan } from './changes'
import { ledger, rangeFlow } from './ledger'
import { defaultSettings, type OneOff } from './model'
import { paydaySummary } from './payday'

// Fictional planner inputs. The transfer is already paired upstream.
const anchor = '2027-01-18'
const plan = (oneOffs: OneOff[]): Plan => ({
  anchor, accounts: { personal: 620, shared: 310 }, oneOffs,
  planned: [], budgetActuals: [], settings: defaultSettings,
})
const purchase: OneOff = {
  id: 'personal:01', date: '2027-01-19', account: 'personal', source: 'bank',
  type: 'expense', label: 'Corner shop', amount: 12.75,
}
const transfer: OneOff = {
  id: 'pair:01', date: '2027-01-21', source: 'bank', type: 'transfer',
  from: 'personal', to: 'shared', label: 'Household contribution', amount: 200,
}

describe('Personal and Shared cash accounts', () => {
  it('replays an overlapping page without dropping a second equal purchase or counting a transfer as spending', () => {
    const second = { ...purchase, id: 'personal:02' }
    const card: OneOff = {
      ...purchase, id: 'shared:01', account: 'shared', date: '2027-01-22',
      amount: 89.11, label: 'Credit card settlement',
    }
    const batch = [purchase, second, transfer, card]
    const replay = [...batch, { ...transfer }, { ...second }, { ...card }]
    const run = (items: OneOff[]) => project(plan(items), anchor, card.date)
    const result = run(replay)
    expect(result).toEqual(run(batch))
    expect(result.txs).toHaveLength(4)
    expect(result.days.find(day => day.date === transfer.date)).toMatchObject({
      personal: 394.50, shared: 510,
    })
    const closing = result.days[result.days.length - 1]
    expect(closing).toMatchObject({ personal: 394.50, shared: 420.89 })
    expect(rangeFlow(result.txs, { personal: closing.personal, shared: closing.shared },
      ['personal', 'shared'])).toMatchObject({ in: 0, out: 114.61 })
    // The card settlement changes cash but is not another budget purchase.
    const book = ledger(replay, [], [], anchor)
    expect(book.actuals.map(t => t.id)).toEqual([purchase.id, second.id])
  })

  it('rejects a conflicting posting under the same ID even when only one cent changed', () => {
    const conflict = { ...purchase, amount: 12.76 }
    for (const entries of [[purchase, conflict], [conflict, purchase]]) {
      expect(() => project(plan(entries), anchor, purchase.date)).toThrow(/conflicting entry ID/i)
    }
  })

  it('withholds an expected credit across date changes, then counts its bank posting exactly once', () => {
    const pending: OneOff = {
      id: 'expected', date: '2027-01-20', source: 'estimate', account: 'personal',
      type: 'income', amount: 300, label: 'Expected repayment',
    }
    const bills: OneOff[] = [
      { ...purchase, amount: 80 },
      { ...transfer, source: 'scheduled' },
      { ...purchase, id: 'bill', date: '2027-01-22', source: 'scheduled', amount: 420 },
      { ...purchase, id: 'travel', date: '2027-01-24', source: 'scheduled', amount: 40 },
    ]
    const summary = (credits: OneOff[], start: string) =>
      paydaySummary(plan([...bills, ...credits]), start, '2027-01-25', 50).accounts
    const [personal, shared] = summary([pending], anchor)
    expect(personal).toMatchObject({
      amount: 180, cautiousLow: -120, cautiousGap: 170, available: 0, firstUncovered: '2027-01-22',
    })
    expect(shared).toMatchObject({ amount: 310, available: 260, unconfirmed: 0 })
    expect(summary([pending], transfer.date)[0]).toMatchObject({
      unconfirmed: 300, cautiousLow: -120, cautiousGap: 170, available: 0,
    })

    const posted: OneOff = { ...pending, id: 'personal:03', source: 'bank', label: 'Repayment' }
    const linked = { ...pending, matchedBankId: posted.id }
    const cleared = summary([linked, posted, { ...posted }], transfer.date)
    expect(cleared).toEqual(summary([posted], transfer.date))
    expect(cleared[0]).toMatchObject({
      amount: 180, cautiousLow: 180, cautiousGap: 0, unconfirmed: 0, available: 130,
    })
  })
})
