import { describe, expect, it } from 'vitest'
import { readBackup } from './backup'
import { project, type Plan } from './changes'
import { defaultSettings, type Planned } from './model'
import { rebalance, type Proposal } from './rebalance'

const today = '2032-01-15'
const options: Proposal = {
  account: 'personal', start: '2032-01-31', savingsAccount: 'rainy_day', savings: 0,
  invest: 0, reserve: 0, limits: {}
}
const want: Planned = {
  id: 'cinema', active: true, type: 'expense', label: 'Cinema', spendClass: 'wants',
  account: 'personal', amount: 40, start: '2031-12-01', recurrence: { kind: 'monthly_fixed', day: 31 }
}
const plan: Plan = {
  anchor: '2032-01-01', settings: defaultSettings,
  accounts: { personal: 1000, shared: 700, invest: 10, rainy_day: 30 },
  planned: [want], oneOffs: [], budgetActuals: []
}
const run = (change: Partial<Proposal>, p = plan) => rebalance(p, today, { ...options, ...change }, ['cinema'])

describe('three-month spending plan', () => {
  it('combines cuts with exactly three clamped contributions per destination and restores spending', () => {
    const snapshot = structuredClone(plan)
    const result = run({ savings: 50, invest: 100, limits: { cinema: 10.01 } })
    expect(result).toMatchObject({
      dates: ['2032-01-31', '2032-02-29', '2032-03-31'], end: '2032-04-29', until: '2032-05-30',
      freed: 89.97, blocked: false
    })
    expect(result.accounts[0].before.amount).toBe(840)
    expect(result.accounts[0].after.amount).toBe(479.97)
    expect(result.accounts[1].before).toEqual(result.accounts[1].after)
    const restored = readBackup(JSON.stringify({ ...result.next, version: 'tacp.v2', goals: [] }))
    const view = project({ ...result.next, planned: restored.planned }, '2031-12-01', '2032-05-31')
    expect(view.txs.filter(t => t.type === 'expense').map(t => t.amount)).toEqual([40, 10.01, 10.01, 10.01, 40, 40])
    for (const to of ['invest', 'rainy_day']) expect(view.txs.filter(t => t.to === to).map(t => t.date)).toEqual(result.dates)
    expect(view.days.at(-1)).toMatchObject({ personal: 439.97, shared: 700, invest: 310, rainy_day: 180 })
    expect(plan).toEqual(snapshot)
    expect(() => run({ savings: 50 }, result.next)).toThrow(/already exists/)
  })

  it('pauses only the selected account and dates and respects the original end date', () => {
    const shared = { ...want, id: 'family', account: 'shared' }
    const p = { ...plan, planned: [{ ...want, recurrence: { ...want.recurrence, until: '2032-04-30' } }, shared] }
    const { next, freed } = run({ limits: { cinema: 0 } }, p)
    const view = project(next, '2031-12-01', '2032-06-30')
    expect(view.txs.filter(t => t.account === 'personal').map(t => t.date)).toEqual(['2031-12-31', '2032-04-30'])
    expect(view.txs.filter(t => t.account === 'shared')).toHaveLength(7)
    expect(freed).toBe(120)
  })

  it('charges only remaining allowances, keeps manual actuals on their original account and preserves matching', () => {
    const p: Plan = { ...plan,
      planned: [
        { ...want, account: 'shared', start: '2032-01-31', budgetCategory: 'Leisure' },
        { ...want, id: 'other', budgetCategory: 'Leisure' }
      ],
      oneOffs: [{ id: 'post', source: 'bank', account: 'shared', type: 'expense',
        amount: 8, date: '2032-01-02', budgetCategory: 'Leisure', label: 'Ticket' }],
      budgetActuals: [
        { id: 'old', category: 'Leisure', amount: 8, date: '2032-01-03', matchedBankId: 'post' },
        { id: 'recent', category: 'Leisure', amount: 29, date: '2032-01-09' }
      ] }
    const { next, freed } = run({ account: 'shared', limits: { cinema: 10 } }, p)
    expect(freed).toBe(63)
    expect(next.oneOffs).toEqual(p.oneOffs)
    expect(next.budgetActuals).toEqual(p.budgetActuals)
    const view = project(next, p.anchor, '2032-02-01')
    expect(view.txs.filter(t => t.account === 'shared').map(t => t.amount)).toEqual([8, 29])
    expect(view.txs.filter(t => t.account === 'personal').map(t => t.amount)).toEqual([40])
  })

  it('checks the paying account, including a bill after the third transfer and any pending income', () => {
    const p: Plan = { ...plan, oneOffs: [
      { id: 'credit', date: '2032-01-22', account: 'shared', type: 'income', amount: 500, label: 'Pending refund' },
      { id: 'bill', date: '2032-05-07', account: 'shared', type: 'expense', amount: 650, label: 'Annual bill' }
    ] }
    const r = run({ account: 'shared', savings: 20, reserve: 25 }, p)
    expect(r.accounts[1].after.amount).toBe(490)
    expect(r.guard).toMatchObject({ cautiousLow: -10, cautiousDate: '2032-05-07', cautiousGap: 35 })
    expect(r.blocked).toBe(true)
    expect(run({ account: 'shared', savings: 10, reserve: 25 }, p).blocked).toBe(true)
    expect(run({ account: 'shared', savings: 10, reserve: 20 }, p).blocked).toBe(false)
    expect(run({ invest: 15 }, p).blocked).toBe(false)
  })

  it('never counts overdraft as investable cash and still permits standalone cuts', () => {
    const p = { ...plan, accounts: { ...plan.accounts, personal: -10 } }
    expect(run({ limits: { cinema: 0 }, invest: 1 }, p).blocked).toBe(true)
    expect(run({ limits: { cinema: 0 } }, p).blocked).toBe(false)
  })

  it('rejects covered transfers, changed rules, exceptions, increases, invalid amounts and missing accounts', () => {
    const posted: Plan = { ...plan, oneOffs: [{ id: 'bank-x', account: 'personal', type: 'expense',
      label: 'Statement', date: '2032-02-15', amount: 10 }, { id: 'bank-y', account: 'personal',
      type: 'expense', date: today, amount: 5, label: 'Statement' }] }
    expect(() => run({ invest: 12 }, posted)).toThrow(/conflicts/)
    expect(() => run({ limits: { cinema: 5 } }, posted)).toThrow(/unposted/)
    for (const changed of [{ active: false }, { account: 'shared' }, { recurrence: { kind: 'none' as const } },
      { overrides: [{ original: '2032-02-29', date: '2032-03-01', amount: 42 }] }]) {
      expect(() => run({ limits: { cinema: 10 } }, { ...plan, planned: [{ ...want, ...changed }] })).toThrow()
    }
    expect(() => rebalance(plan, today, { ...options, limits: { cinema: 12 } }, [])).toThrow()
    const invalid: Partial<Proposal>[] = [{}, { limits: { missing: 1 } }, { limits: { cinema: 41 } }, { limits: { cinema: -1 } },
      { invest: 1.005 }, { invest: NaN }, { invest: 10, reserve: -1 }, { savings: 100, savingsAccount: 'shared' },
      { savings: 10, savingsAccount: 'missing' }, { invest: 1, start: today }, { invest: 1, start: '2032-08-01' }]
    for (const change of invalid) expect(() => run(change)).toThrow()
  })
})

it('does not fund transfers from a salary that could clear later the same day',()=>{
  const p:Plan={...plan,planned:[],accounts:{...plan.accounts,personal:115},oneOffs:[
    {id:'pay',date:'2032-02-29',account:'personal',type:'income',amount:400,label:'Salary'},
    {id:'bill',date:'2032-02-29',account:'personal',type:'expense',amount:12,label:'Bill'}
  ]}
  const preview=run({savings:35,invest:15,reserve:5},p)
  expect(preview.guard.cautiousGap).toBe(0)
  expect(preview.blocked).toBe(true)
  expect(preview.clearingRisk).toEqual({date:'2032-02-29',gap:2})
  expect(run({savings:34,invest:15,reserve:5},p).blocked).toBe(false)
})

it('keeps scheduled payroll with a provisional pay date and separates genuinely pending credits',()=>{
  const pay:Planned={...want, id:'pay',type:'income',label:'Monthly payroll (pay date provisional)',
    amount:300,spendClass:undefined,recurrence:{kind:'monthly_fixed',day:20}}
  const p:Plan={...plan,anchor:today,accounts:{...plan.accounts,personal:50},planned:[
    pay,{...want,amount:250}
  ],oneOffs:[{id:'one',type:'income',account:'personal',amount:35,date:'2032-01-19',label:'Pending payment'}]}
  const result=run({invest:20},p)
  expect(result.accounts[0].after).toMatchObject({amount:50,unconfirmed:35,cautiousLow:50})
  expect(result.guard.unconfirmed).toBe(35)
  expect(result.blocked).toBe(false)
  for(const label of ['Provisional payroll','Payroll, pay date provisional, payment not received','Payroll bonus, pay date tentative']){
    const risk=run({invest:20},{...p,planned:[{...pay,label},p.planned[1]]})
    expect(risk.guard.unconfirmed).toBeGreaterThan(35)
    expect(risk.blocked).toBe(true)
  }
})
