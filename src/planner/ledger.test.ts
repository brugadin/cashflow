import { describe, expect, it } from 'vitest'
import { defaultSettings, OneOff, Planned } from './model'
import { Actual, cents, ledger, rangeFlow, variableScenario } from './ledger'
import { simulate, expandPlanned } from './sim'
import { extractSimulationData } from './simulation-extractor'
import { readBackup } from './backup'

const anchor = '2026-12-13'
const accounts = { personal: 100, shared: -10, invest: 500 }
function bank(id: string, date: string, amount: number, label = 'Unknown'): OneOff {
  return { id: 'bank26-' + id, date, label, amount, type: 'expense', account: 'personal' }
}
const pair: OneOff = { id: 'bank26-transfer', date: '2026-09-10', type: 'transfer',
  from: 'personal', to: 'shared', label: 'Transfer', amount: 25 }
const posted: OneOff[] = [
  bank('a','2026-09-01',10,'Albert Heijn'),
  bank('b','2026-09-01',10,'Albert Heijn'),
  pair,
  { ...bank('pay','2026-10-23',800,'Salary'), type: 'income' },
  { ...bank('shared','2026-12-09',20), account: 'shared' },
  bank('last','2026-12-12',0.01),
]
const rule: Planned = { id:'pay', type:'income', active:true, label:'Salary', amount:900,
  account:'personal', start:'2026-09-01', recurrence:{kind:'monthly_fixed', day:25} }
const manual: Actual = { id:'manual', date:'2026-09-01', category:'Groceries', account:'personal', amount:10 }
const run = (from: string, to: string, plans = [rule], entries = posted) =>
  simulate(accounts, plans, entries, new Date(from), new Date(to), defaultSettings, [manual], new Date(anchor))

describe('posted bank history', () => {
  it('does not invent history before the first posting, even after jumping to a distant forecast', () => {
    const salary = { ...rule, start: '2025-01-01' }
    const plans = [salary, { ...salary, id:'move', type:'transfer' as const, from:'personal', to:'shared' }]
    const selected = run('2026-09-01', '2027-06-13', plans)
    run('2029-01-01', '2030-10-31', plans)
    const wide = run('2026-06-13', '2027-06-13', plans)
    expect(wide.days[0].date).toBe('2026-09-01')
    expect(wide).toEqual(selected)
    const missing = run('2026-06-17', '2026-06-17', plans)
    expect(missing.days).toEqual([])
    expect(missing.txs).toEqual([])
    const historical = run('2026-06-13', '2026-09-30', plans)
    expect(historical).toEqual(run('2026-09-01', '2026-09-30', plans))
  })

  it('extends the available period with earlier posted rows without changing later balances', () => {
    const salary = { ...rule, start: '2025-01-01' }
    const entries = [...posted, bank('before','2026-06-17',5.50), { ...pair, id:'bank26-early',date:'2026-06-17' }]
    const wide = run('2026-06-13', '2027-06-13', [salary], entries)
    const june = run('2026-06-17', '2026-06-17', [salary], entries)
    expect(june.txs).toHaveLength(2)
    expect(june.days).toEqual([wide.days[0]])
    expect(june.days[0]).toMatchObject({ date:'2026-06-17', personal:-654.99, shared:-15 })
    expect(wide.days.filter(d => d.date >= '2026-09-01')).toEqual(run('2026-09-01', '2027-06-13', [salary]).days)
  })

  it('does not count a planned debit before the second bank account first posts', () => {
    const debit = { ...rule, account:'shared', type:'expense' as const, recurrence:{kind:'monthly_fixed' as const,day:5} }
    expect(run('2026-09-01','2026-09-30',[debit])).toEqual(run('2026-09-01','2026-09-30',[]))
  })

  it('reports the available period only and never substitutes current balances for missing history', () => {
    const summary = (end: string) => extractSimulationData(accounts, [rule], posted, '2026-06-13', end, {anchorDate:anchor})
    const partial = summary('2026-09-30')
    expect(partial.overallSummary).toMatchObject({reportStartDate:'2026-09-01', totalDays:30})
    expect(partial.dailySummaries).toHaveLength(30)
    const empty = summary('2026-08-31')
    expect(empty.overallSummary).toMatchObject({totalDays:0, accounts:[]})
    expect(empty.dailySummaries).toEqual([])
  })

  it('retains identical purchases, matches repeated import IDs once and exposes per-account cutoffs', () => {
    const book = ledger([...posted,...posted],[manual],[rule],anchor)
    expect(book.coverage.personal.last).toBe('2026-12-12')
    expect(book.coverage.shared.last).toBe('2026-12-09')
    expect(book.transactions).toHaveLength(6)
    expect(book.actuals.filter(a => a.category === 'Groceries')).toHaveLength(2)
    expect(book.superseded).toHaveLength(1)
    expect(book.actuals.find(a => a.amount === 0.01)?.category).toBe('Unclassified')
  })

  it('counts both transfer legs once and excludes them from external totals', () => {
    const result = run('2026-09-01','2026-09-30')
    const closing = result.days[result.days.length - 1]
    const flow = rangeFlow(result.txs, closing, Object.keys(accounts))
    expect(result.days).toHaveLength(30)
    expect(result.txs).toHaveLength(3)
    expect([flow.in, flow.out]).toEqual([0,20])
    expect(flow.rows.find(r => r.id === 'personal')).toMatchObject({opening:-654.99, closing:-699.99, out:45})
    expect(flow.rows.find(r => r.id === 'shared')).toMatchObject({opening:-15, closing:10, in:25})
  })

  it('avoids replaying past rules, payslip copies, manual actuals or cut-off gaps into the anchor', () => {
    const copy = { ...posted[3], id:'payslip' }
    const gap = { ...posted[4], id:'bill', date:'2026-12-11' }
    const r = run('2026-09-01',anchor,[rule],[...posted,copy,gap])
    expect(r.txs).toHaveLength(posted.length)
    expect(r.days[r.days.length-1]).toEqual({date:anchor,...accounts})
    expect(r.days.find(d => d.date === '2026-12-10')?.shared).toBe(-10)
  })

  it('uses the same opening, budget and transactions for the extracted summary', () => {
    const result = extractSimulationData(accounts,[rule],posted,'2026-09-01','2026-09-30',
      {anchorDate:anchor, budgetActuals:[manual]})
    expect(result.budgets.find(b => b.category === 'Groceries')?.actualSpent).toBe(20)
    expect(result.dailySummaries[0].transactions).toHaveLength(2)
    expect(result.overallSummary.netCashFlow).toBeCloseTo(-20)
  })

  it('keeps card, broker and refund movements in cash flow only', () => {
    const special: OneOff[] = [bank('one','2026-10-01',100,'Creditcard'),
      bank('two','2026-10-01',20,'Broker transfer'),
      {...bank('three','2026-10-03',5,'Refund'),type:'income'}]
    const book = ledger(special,[],[],anchor)
    expect(book.actuals).toEqual([])
    expect(book.transactions.map(t=>t.treatment)).toEqual(['Card settlement','Broker movement','Refund'])
    expect(rangeFlow(book.transactions,accounts,['personal'])).toMatchObject({ in:5,out:120 })
  })

  it('uses the last complete months for a separate variable scenario', () => {
    const book = ledger([...posted,{...bank('shop','2026-11-07',61),variableRetail:true}],[],[],anchor)
    const sc = variableScenario(book.transactions,book.coverage,anchor,anchor,'2027-01-12')
    expect(sc).toEqual({months:2, days:61, sum:6100, estimate:3100})
  })
})

describe('forecast and calendar boundaries', () => {
  it('includes scheduled instalments once, excludes inactive gross payments and preserves the net baseline', () => {
    const plans = [rule, { ...rule, id:'bonus',active:false,amount:2000 },
      ...['2026-12-27','2027-01-07','2027-02-06'].map(start => ({
        ...rule, id:start, type:'expense' as const, label:'Bill', start, amount:50, recurrence:{kind:'none' as const}
      }))]
    const short = run(anchor,'2027-01-12',plans)
    expect(short.days).toHaveLength(31)
    expect(short.txs.map(t=>t.amount)).toEqual([900,50,50])
    const q1 = run('2027-01-01','2027-03-31',plans)
    expect(q1.days[0].personal).toBe(950)
    expect(q1.txs.filter(t=>t.type==='income').map(t=>t.amount)).toEqual([900,900,900])
    const year = run('2027-01-01','2027-12-31',plans)
    expect(year.days).toHaveLength(365)
    expect(year.days.slice(0,90)).toEqual(q1.days)
    expect(year.days[364].personal).toBe(11650)
  })

  it('keeps month-end and weekly dates stable through DST and clamps short months', () => {
    const dates = (recurrence: Planned['recurrence']) => expandPlanned({...rule, recurrence},
      new Date('2027-02-01'),new Date('2027-04-30'),defaultSettings).map(t=>t.date)
    const ends = ['2027-02-28','2027-03-31','2027-04-30']
    expect(dates({kind:'monthly_fixed',day:31})).toEqual(ends)
    expect(dates({kind:'monthly_eom'})).toEqual(ends)
    expect(dates({kind:'monthly_lbd'})[0]).toBe('2027-02-26')
    expect(dates({kind:'weekly',dayOfWeek:0})).toContain('2027-04-04')
  })

  it('keeps the full scheduled investment amount in daily balances and Flow', () => {
    const etf: Planned = {...rule, type:'transfer',from:'personal',to:'invest',start:anchor,recurrence:{kind:'none'}}
    const r = simulate(accounts,[etf],[],new Date(anchor),new Date(anchor),{...defaultSettings,guardrailFloor:80})
    expect(r.txs[0].amount).toBe(900)
    expect(r.days[0]).toMatchObject({personal:-800,invest:1400})
  })

  it('deducts posted spending from one matching weekly allowance only', () => {
    const budget: Planned = {...rule,type:'expense',account:'personal',amount:20,budgetCategory:'Wants',
      recurrence:{kind:'weekly',dayOfWeek:0}}
    const result = run(anchor,'2026-12-20',[budget],[{...posted[5],budgetCategory:'Wants'}])
    expect(result.txs.map(t=>cents(t.amount))).toEqual([1999,2000])
  })
})

describe('backup import and rollback', () => {
  const snapshot = { version:'tacp.v3', balancesStart:anchor, accounts, planned:[rule], settings:defaultSettings,
    oneOffs:posted, budgetActuals:[manual], uiPrefs:{showCats:{},showScens:{}}, goals:[], dateRange:{start:anchor,end:'2027-01-12'} }
  it('round-trips extended keys, repeated IDs and the pre-change snapshot', () => {
    const json = JSON.stringify(snapshot)
    const restore = (file:string) => readBackup(file)
    const first = restore('\uFEFF'+json)
    expect(first.extra?.budgetActuals).toEqual([manual])
    const changed = restore(JSON.stringify({...snapshot,accounts:{...accounts,personal:0},oneOffs:[...posted,...posted]}))
    expect(changed.oneOffs).toEqual(first.oneOffs)
    expect(changed.accounts.personal).toBe(0)
    expect(restore(json)).toEqual(first)
    expect(restore(JSON.stringify({...snapshot,version:'tacp.v2'})).extra).toBeUndefined()
  })
  it('rejects invalid anchors or conflicting IDs before restore', () => {
    expect(()=>readBackup(JSON.stringify({...snapshot,balancesStart:'2026-13-01'}))).toThrow()
    expect(()=>readBackup(JSON.stringify({...snapshot,oneOffs:[pair,{...pair,amount:10}]}))).toThrow()
  })
})
