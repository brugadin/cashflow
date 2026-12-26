import { describe, expect, it } from 'vitest'
import { defaultSettings, type OneOff, type Planned } from './model'
import { simulate } from './sim'
import { spendingReport } from './spending'

const start = '2030-04-01', end = '2030-04-30'
function debit(id: string, label: string, amount: number, fields: Partial<OneOff> = {}): OneOff {
  return { id, label, amount, account: 'personal', date: start, type: 'expense', source: 'scheduled', ...fields }
}
function totals(groups: ReturnType<typeof spendingReport>['groups']) {
  return Object.fromEntries(groups.map(g => [g.label, g.amount]))
}

describe('conscious spending', () => {
  it('uses the selected dates inclusively and reconciles each view in cents', () => {
    const report = spendingReport([
      debit('previous', 'Mortgage', 800, { date: '2030-03-31' }),
      debit('home', 'Mortgage', 864.03, { source: 'estimate' }),
      debit('care', 'BSO', 197.05, { source: 'manual', budgetCategory: 'Fixed bills' }),
      debit('bill', 'Health insurance', 48.51, { source: 'bank', budgetCategory: 'Unclassified' }),
      debit('debt', 'Loan repayment', 81.64, { date: end }),
      debit('next', 'Mortgage', 900, { date: '2030-05-01' }),
    ], start, end)
    expect(totals(report.groups)).toEqual({
      Housing: 86403, Childcare: 19705, Insurance: 4851, 'Loans & instalments': 8164,
    })
    expect(report.recorded).toBe(24556)
    expect(report.planned).toBe(94567)
    expect(report.total).toBe(119123)
    expect(totals(report.classes)).toEqual({ 'Living costs':24556, 'Debt payments':94567 })
  })

  it('uses a specific budget over the merchant, preserving explicit classes independently', () => {
    const report = spendingReport([
      debit('food', 'Groceries', 26, { budgetCategory: 'Spring trip', source: 'manual' }),
      debit('hotel', 'Trip estimate · hotel', 71, { source: 'estimate' }),
      debit('gift', 'Market', 13, { budgetCategory: 'Groceries', spendClass: 'wants' }),
    ], start, end)
    expect(totals(report.groups)).toEqual({ Travel: 9700, Groceries: 1300 })
    expect(report.classes.find(g => g.label === 'Wants')?.items.map(i => i.tx.id)).toContain('gift')
  })

  it('separates card settlements from purchases, even before the repayment posts', () => {
    const report = spendingReport([
      debit('purchase', 'Groceries', 35.41, { source: 'manual', budgetCategory: 'Groceries' }),
      debit('last', 'Card issuer', 120, { treatment: 'Card settlement', source: 'bank' }),
      debit('next', 'Credit card repayment (expected)', 35.41, { source: 'estimate' }),
      debit('pay', 'Salary', 400, { type: 'income' }),
      debit('broker', 'Broker', 60, { treatment: 'Broker movement', source: 'bank' }),
    ], start, end)
    expect(totals(report.separate)).toEqual({ 'Card repayments': 15541 })
    expect(totals(report.groups)).toEqual({ Groceries: 3541 })
    expect(report).toMatchObject({ total: 3541, recorded: 3541, planned: 0 })
  })

  it('counts allocations to goals and investments once and skips internal cash movements', () => {
    const transfer = (id: string, to: string, amount: number, spendClass?: OneOff['spendClass']) =>
      debit(id, 'Transfer', amount, { type: 'transfer', account: undefined, from: 'personal', to, spendClass })
    const report = spendingReport([
      transfer('household', 'shared', 700, 'fixed'),
      transfer('save', 'new_roof', 44),
      transfer('fund', 'invest', 66),
    ], start, end, ['shared', 'invest', 'new_roof'])
    expect(totals(report.groups)).toEqual({ Savings: 4400, Investments: 6600 })
    expect(totals(report.classes)).toEqual(totals(report.groups))
    expect(report.total).toBe(11000)
  })

  it('keeps indistinguishable payments separate and allows a reversible correction for just one', () => {
    const rows = ['one', 'two'].map(id => debit(id, 'PayPal', 10.01, { source: 'bank' }))
    const snapshot = structuredClone(rows)
    const before = spendingReport(rows, start, end)
    expect(totals(before.groups)).toEqual({ 'Needs review': 2002 })
    const key = before.groups[0].items.find(i => i.tx.id === 'one')!.key
    const after = spendingReport([...rows].reverse(), start, end, [], { [key]: 'Groceries' })
    expect(totals(after.groups)).toEqual({ 'Needs review': 1001, Groceries: 1001 })
    expect(after.groups.find(g => g.label === 'Groceries')?.items[0].tx.id).toBe('one')
    expect(after.total).toBe(before.total)
    expect(rows).toEqual(snapshot)
    expect(spendingReport(rows, start, end, [], {})).toEqual(before)
  })

  it('counts posted and manual purchases plus only the unused part of an allowance', () => {
    const allowance: Planned = { id: 'food', active: true, type: 'expense', label: 'Weekly groceries',
      amount: 65, account: 'personal', start, budgetCategory: 'Groceries', recurrence: { kind: 'weekly', dayOfWeek: 0 } }
    const posting = debit('market', 'Market', 12.35, { source: 'bank', budgetCategory: 'Groceries' })
    const sunday = '2030-04-07'
    const projection = simulate({ personal: 180 }, [allowance], [posting, posting],
      new Date(start), new Date(sunday), defaultSettings, [
        { id: 'matched', date: start, category: 'Groceries', amount: 12.35, matchedBankId: 'market' },
        { id: 'fresh', date: '2030-04-03', category: 'Groceries', amount: 7.16, account: 'personal' },
      ])
    const report = spendingReport(projection.txs, start, sunday)
    expect(totals(report.groups)).toEqual({ Groceries: 6500 })
    expect(report.groups[0].items).toHaveLength(3)
    expect(report).toMatchObject({ recorded: 1951, planned: 4549, total: 6500 })
    expect(projection.days[6].personal).toBe(115)
  })
})

it('separates optional subscriptions from required bills and protects committed instalments',()=>{
  const report=spendingReport([
    debit('stream','Netflix',9,{spendClass:'fixed',source:'bank',budgetCategory:'Fixed bills'}),
    debit('sport','Gym membership',31),
    debit('fees','Municipal levy',4.05),
    debit('health','Health insurance',80),
    debit('energy','Energy bill (two instalments)',30),
    debit('inst','Game console installment 2 of 3',50),
    debit('bill','Credit card annual fee',12),
    debit('lending','Money lent',50),
    debit('cash','ATM withdrawal',30),
  ],start,end)
  expect(totals(report.classes)).toEqual({Wants:4000,'Debt payments':5000,'Living costs':11405,'Needs review':1200})
  expect(totals(report.separate)).toEqual({'Money lent':5000,'Cash withdrawals':3000})
})

it('preserves an individual category across temporary spending limits',()=>{
  const row=debit('hobby-2030-04-04','Cinema',10,{source:'estimate'})
  const key=spendingReport([row],start,end).groups[0].items[0].key
  for (const id of ['hobby-limit-2030-04-01-2030-04-04','hobby-resume-2030-01-01-2030-04-04']) {
    expect(totals(spendingReport([{...row,id}],start,end,[],{[key]:'Transport'}).classes)).toEqual({'Living costs':1000})
  }
})
