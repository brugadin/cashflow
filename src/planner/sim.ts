// Pure simulation and projection helpers.
// No UI imports. Designed for reuse and unit testing.

import { AccountsMap, OneOff, Planned, ScenarioSet, SettingsState, addDays, endOfMonth, iso, lastBusinessDay, monthDate } from './model'

import { Actual, accountsOf, bankHistoryStart, cents, covered, euros, isPosted, ledger, signed } from './ledger'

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
  if (!p.active || p.start > iso(end)) return []
  const rec = p.recurrence ?? { kind: 'none' }
  const lower = [p.start, iso(start)].sort()[1]
  const upper = [rec.until || iso(end), iso(end)].sort()[0]
  if (lower > upper) return []
  const out: OneOff[] = []
  const push = (d: Date) => {
    const date = iso(d)
    if (date < lower || date > upper) return
    let amount = cents(p.amount)
    if (p.type === 'expense' && p.budgetCategory && rec.kind !== 'none') {
      const first = rec.kind === 'weekly' ? iso(addDays(d, -6)) : date.slice(0,7) + '-01'
      const last = rec.kind === 'weekly' ? date : iso(endOfMonth(d))
      const spent = actuals.filter(a => a.category === p.budgetCategory && (!a.account || a.account === p.account)
        && a.date >= first && a.date <= last).reduce((sum, a) => sum + cents(a.amount), 0)
      if (spent && date < anchor) return
      amount -= spent
    }
    if (amount < 1) return
    const estimate = rec.kind !== 'none' || /expected|estimate|around|provisional/i.test(p.label)
    out.push({ id: p.id + '-' + date, date, label: p.label, type: p.type, amount: euros(amount),
      from: p.from, to: p.to, account: p.account, source: estimate ? 'estimate' : 'scheduled',
      spendClass: p.spendClass, budgetCategory: p.budgetCategory })
  }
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
  return out
}

export function simulate(
  accounts: AccountsMap, planned: Planned[], oneOffs: OneOff[], start: Date, end: Date,
  settings: SettingsState, budgetActuals: Actual[] = [], anchorDate: Date = start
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
  for (const p of planned) {
    for (const t of expandPlanned(p, new Date(lower), new Date(upper), settings, book.actuals, anchor)) {
      // An imported account may first post later than its counterpart.
      // A scheduled item is not evidence that it moved before that posting.
      if (t.date < anchor && accountsOf(t).some(key => book.coverage[key]?.first < anchor)) continue
      if (!covered(t, book.coverage, anchor)) entries.push(t)
    }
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
      let t = entries[index++]
      if (date >= anchor && t.type === 'transfer' && t.from === 'personal' && t.to === 'invest') {
        if (!isPosted(t)) {
          const limit = Math.max(0, balances.personal - cents(settings.guardrailFloor))
          t = { ...t, amount: euros(Math.min(cents(t.amount), limit)) }
        }
        if (!t.amount) continue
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
