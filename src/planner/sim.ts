// Pure simulation and projection helpers.
// No UI imports. Designed for reuse and unit testing.

import { AccountsMap, OneOff, Planned, ScenarioSet, SettingsState, addDays, endOfMonth, iso, lastBusinessDay, monthDate } from './model'

import { Actual, accountsOf, bankHistoryStart, cents, covered, euros, ledger, signed } from './ledger'

export function dailyFactor(annual: number) {
  return Math.pow(1 + annual, 1 / 365)
}

export function classifyPlanned(pl: Planned) {
  return {
    isETF: pl.type === 'transfer' && pl.to === 'invest',
    isTravel:
      pl.type === 'transfer' && ['dr_flights', 'dr_resort', 'dr_car', 'dr_excursions', 'ski_fund'].includes(pl.to as string),
    isWants: /^Wants/.test(pl.label),
  }
}

// Calendar dates are UTC day keys throughout the simulation. Local midnight
// would shift a month-end payment back a day in positive-offset time zones.
export function expandPlanned(p: Planned, start: Date, end: Date, _settings: SettingsState,
  actuals: Pick<Actual, 'category' | 'amount' | 'date' | 'account'>[] = [], anchor = iso(new Date())): OneOff[] {
  return expandPlannedCashOnly(p,start,end,actuals,anchor)
}
// Cash occurrence expansion has no SettingsState input. Settings affect UI
// guidance and other projections, never the existing saved payment rules.
export function expandPlannedCashOnly(p: Planned, start: Date, end: Date,
  actuals: Pick<Actual, 'category' | 'amount' | 'date' | 'account'>[] = [], anchor = iso(new Date())): OneOff[] {
  if (!p.active) return []
  const rec = p.recurrence ?? { kind: 'none' }
  const lower = [p.start, iso(start)].sort()[1]
  const upper = [rec.until || iso(end), iso(end)].sort()[0]
  // Include moved occurrences when their original date is outside the viewport.
  const overrides = new Map((p.overrides || []).map(o => [o.original, o]))
  const windowStart = iso(start), windowEnd = iso(end)
  const out: OneOff[] = []
  const push = (d: Date, changed = false) => {
    const original = iso(d)
    if (!changed && (original < lower || original > upper || overrides.has(original))) return
    const override = overrides.get(original)
    const date = override?.date ?? original
    if (override?.matchedBankId || date < windowStart || date > windowEnd) return
    let amount = cents(override?.amount ?? p.amount)
    if (p.type === 'expense' && p.budgetCategory && rec.kind !== 'none') {
      const first = rec.kind === 'weekly' ? iso(addDays(new Date(date), -6)) : date.slice(0,7) + '-01'
      const last = rec.kind === 'weekly' ? date : iso(endOfMonth(new Date(date)))
      const spent = actuals.filter(a => a.category === p.budgetCategory && (!a.account || a.account === p.account)
        && a.date >= first && a.date <= last).reduce((sum, a) => sum + cents(a.amount), 0)
      if (spent && date < anchor) return
      amount -= spent
    }
    if (amount < 1) return
    const estimate = rec.kind !== 'none' || /expected|estimate|around|provisional/i.test(p.label)
    out.push({ id: p.id + '-' + original, date, label: p.label, type: p.type, amount: euros(amount),
      from: p.from, to: p.to, account: p.account, source: estimate ? 'estimate' : 'scheduled',
      spendClass: p.spendClass, budgetCategory: p.budgetCategory })
  }
  for (const o of overrides.values()) push(new Date(o.original), true)
  if (lower > upper) return out
  if (rec.kind === 'none') push(new Date(p.start))
  else if (rec.kind === 'weekly') {
    const first = new Date(lower)
    const offset = ((rec.dayOfWeek ?? 0) - first.getUTCDay() + 7) % 7
    for (let d = addDays(first, offset); iso(d) <= upper; d = addDays(d, 7)) push(d)
  } else {
    const month = new Date(lower.slice(0,7) + '-01')
    while (iso(month) <= upper) {
      const last = endOfMonth(month)
      if (rec.kind === 'monthly_eom') push(last)
      if (rec.kind === 'monthly_lbd') push(lastBusinessDay(month))
      if (rec.kind === 'monthly_fixed') push(monthDate(month.getUTCFullYear(), month.getUTCMonth(),
        Math.min(rec.day || 1, last.getUTCDate())))
      month.setUTCMonth(month.getUTCMonth() + 1)
    }
  }
  return out.sort((a,b) => a.date.localeCompare(b.date))
}

export function simulate(
  accounts: AccountsMap, planned: Planned[], oneOffs: OneOff[], start: Date, end: Date,
  _settings: SettingsState, budgetActuals: Actual[] = [], anchorDate: Date = start
) {
  return simulateCashOnly(accounts,planned,oneOffs,start,end,budgetActuals,anchorDate)
}
// Explicit settings-independent booked/forecast cash calculation.
export function simulateCashOnly(
 accounts:AccountsMap,planned:Planned[],oneOffs:OneOff[],start:Date,end:Date,
 budgetActuals:Actual[]=[],anchorDate:Date=start
) {
  const anchor = iso(anchorDate)
  const book = ledger(oneOffs, budgetActuals, planned, anchor)
  const first = bankHistoryStart(book.coverage, anchor)
  const requested = iso(start), to = iso(end)
  const from = first && requested < first ? first : requested
  const days: Array<{date: string} & Record<string, any>> = []
  const txs: OneOff[] = []
  const etfInflowsByDate: Record<string, number> = {}
  if (from > to) return { days, txs, etfInflowsByDate }

  // Reconstruct to the anchor even if the entire requested window is historical.
  // Likewise carry intervening activity forward for a later-only window.
  const lower = from < anchor ? from : anchor
  const upper = to < anchor ? iso(addDays(new Date(anchor), -1)) : to
  const entries = book.transactions.filter(t => t.date >= lower && t.date <= upper)
  const allowances: { tx: OneOff; weekly: boolean }[] = []
  for (const p of planned) {
    const allowance = p.type === 'expense' && p.budgetCategory && p.recurrence.kind !== 'none'
    let ruleStart = lower
    // Earlier rules can already have used an actual that overlaps this window.
    // Include its full month for allocation, even across a weekly boundary.
    // Imported history replaces pre-anchor rules, so it needs no lookback.
    if (allowance && p.account && !(book.coverage[p.account]?.first < anchor)) {
      for (const a of book.actuals) {
        if (a.account === p.account && a.category === p.budgetCategory && a.date < ruleStart) ruleStart = a.date
      }
      ruleStart = ruleStart.slice(0, 7) + '-01'
    }
    for (const t of expandPlannedCashOnly(p, new Date(ruleStart), new Date(upper), [], anchor)) {
      // An imported account may first post later than its counterpart.
      // A scheduled item is not evidence that it moved before that posting.
      if (t.date < anchor && accountsOf(t).some(key => book.coverage[key]?.first < anchor)) continue
      if (covered(t,book.coverage,anchor)) continue
      if (allowance) {
        allowances.push({tx:t,weekly:p.recurrence.kind === 'weekly'})
      } else entries.push(t)
    }
  }
  // Allocate each cent of actual spending once across overlapping rules, in due order.
  const unallocated = book.actuals.map(a=>({...a,left:cents(a.amount)}))
  allowances.sort((a,b)=>a.tx.date.localeCompare(b.tx.date) || a.tx.id.localeCompare(b.tx.id))
  for (const {tx,weekly} of allowances) {
    const first = weekly ? iso(addDays(new Date(tx.date),-6)) : tx.date.slice(0,7)+'-01'
    const last = weekly ? tx.date : iso(endOfMonth(new Date(tx.date)))
    let left = cents(tx.amount)
    for (const a of unallocated) {
      if (!left) break
      if (a.category!==tx.budgetCategory || a.account!==tx.account || a.date<first || a.date>last) continue
      const used = Math.min(left,a.left)
      a.left -= used
      left -= used
    }
    // Earlier allowances only allocate spending. The opening balance already includes that history.
    if (tx.date >= lower && left > 0 && !(tx.date < anchor && left < cents(tx.amount)))
      entries.push({...tx,amount:euros(left)})
  }
  entries.sort((a,b) => a.date.localeCompare(b.date))
  const balances = Object.fromEntries(Object.entries(accounts).map(([k,v]) => [k, cents(v)]))
  const move = (t: OneOff, direction: number) => {
    for (const key of accountsOf(t)) balances[key] = (balances[key] || 0) + direction * signed(t, key)
  }
  for (const t of entries) if (t.date < anchor) move(t, -1)

  let index = 0
  for (let d = new Date(lower); iso(d) <= upper; d = addDays(d,1)) {
    const date = iso(d)
    while (index < entries.length && entries[index].date === date) {
      const t = entries[index++]
      if (date >= anchor && t.type === 'transfer' && t.from === 'personal' && t.to === 'invest') {
        // A cash threshold can trigger a warning, never rewrite a payment.
        etfInflowsByDate[date] = euros(cents(etfInflowsByDate[date] || 0) + cents(t.amount))
      }
      move(t, 1)
      if (date >= from && date <= to) txs.push(t)
    }
    if (date >= from && date <= to) {
      const day = Object.fromEntries(Object.entries(balances).map(([k,v]) => [k, euros(v)]))
      days.push({ ...day, date })
    }
  }
  return { days, txs, etfInflowsByDate }
}

export function computeProfitSeries(
  days: { date: string }[],
  etfInflowsByDate: Record<string, number>,
  alloc: { ai: number; tech: number; global: number },
  returns: { ai: ScenarioSet; tech: ScenarioSet; global: ScenarioSet }
) {
  const keys = ['ai', 'tech', 'global'] as const
  const totalAlloc = Math.max(alloc.ai + alloc.tech + alloc.global, 1)
  const af = { ai: alloc.ai / totalAlloc, tech: alloc.tech / totalAlloc, global: alloc.global / totalAlloc } as const
  const value: any = { ai: { bear: 0, base: 0, bull: 0 }, tech: { bear: 0, base: 0, bull: 0 }, global: { bear: 0, base: 0, bull: 0 } }
  const contrib: any = { ai: 0, tech: 0, global: 0 }
  const f: any = {
    ai: { bear: dailyFactor(returns.ai.bear), base: dailyFactor(returns.ai.base), bull: dailyFactor(returns.ai.bull) },
    tech: { bear: dailyFactor(returns.tech.bear), base: dailyFactor(returns.tech.base), bull: dailyFactor(returns.tech.bull) },
    global: { bear: dailyFactor(returns.global.bear), base: dailyFactor(returns.global.base), bull: dailyFactor(returns.global.bull) },
  }
  const out: Record<string, any> = {}
  for (const d of days) {
    for (const k of keys) {
      value[k].bear *= f[k].bear
      value[k].base *= f[k].base
      value[k].bull *= f[k].bull
    }
    const inflow = etfInflowsByDate[d.date] || 0
    if (inflow > 0) {
      const aiAmt = inflow * af.ai
      const techAmt = inflow * af.tech
      const glAmt = inflow * af.global
      contrib.ai += aiAmt
      contrib.tech += techAmt
      contrib.global += glAmt
      value.ai.bear += aiAmt
      value.ai.base += aiAmt
      value.ai.bull += aiAmt
      value.tech.bear += techAmt
      value.tech.base += techAmt
      value.tech.bull += techAmt
      value.global.bear += glAmt
      value.global.base += glAmt
      value.global.bull += glAmt
    }
    out[d.date] = {
      ai_bear_profit: value.ai.bear - contrib.ai,
      ai_base_profit: value.ai.base - contrib.ai,
      ai_bull_profit: value.ai.bull - contrib.ai,
      tech_bear_profit: value.tech.bear - contrib.tech,
      tech_base_profit: value.tech.base - contrib.tech,
      tech_bull_profit: value.tech.bull - contrib.tech,
      global_bear_profit: value.global.bear - contrib.global,
      global_base_profit: value.global.base - contrib.global,
      global_bull_profit: value.global.bull - contrib.global,
    }
  }
  return out
}
