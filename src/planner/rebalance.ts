import type { Plan } from './changes'
import { cents, coverageOf, covered, euros, signed } from './ledger'
import { addMonths, isCoreRequiredAccount, isIsoDate, iso, type Planned } from './model'
import { cashKeys, cashProjection, position, shift, uncertain, type CashKey, type Projection } from './payday'
import { expandPlanned } from './sim'

export type Proposal = {
  account: CashKey
  start: string
  savings: number
  savingsAccount: string
  invest: number
  reserve: number
  limits: Record<string, number>
}

const valid = (value: number) => value >= 0 && Number.isSafeInteger(cents(value)) &&
  Math.abs(cents(value) - 100 * value) < 1e-6

// Keep the first segment in its original slot. Unassigned manual actuals inherit
// their account from the first matching rule, even when that rule has ended.
function limitRule(p: Planned, start: string, end: string, amount: number): Planned[] {
  const before = p.start < start
  const stop = p.recurrence.until
  const resume = !stop || stop > end
  const parts: Planned[] = []
  if (before) parts.push({ ...p, recurrence: { ...p.recurrence, until: shift(start, -1) } })
  parts.push({
    ...p, id: before ? p.id + '-limit-' + start : p.id, start: before ? start : p.start,
    active: amount > 0, amount: amount || p.amount, recurrence: { ...p.recurrence, until: resume ? end : stop }
  })
  if (resume) parts.push({ ...p, id: p.id + '-resume-' + start, start: shift(end, 1) })
  return parts
}

// All proposal amounts are euros. Only the schedules in the returned draft
// change. Bank history, manual actuals and the original plan stay intact.
export function rebalance(plan: Plan, today: string, proposal: Proposal, optionalIds: string[]) {
  const { account, start, savings, savingsAccount, invest, reserve, limits } = proposal
  const from = today > plan.anchor ? today : plan.anchor
  if (!isIsoDate(today) || !isIsoDate(plan.anchor) || !isIsoDate(start) || start <= today ||
      start < plan.anchor || start > shift(today, 90))
    throw Error('Start within the next 90 days, on or after the opening balance date.')
  if (!cashKeys.includes(account) || !Number.isFinite(plan.accounts[account]))
    throw Error('Choose a cash account with an opening balance.')
  if (![savings, invest, reserve, ...Object.values(limits)].every(valid))
    throw Error('Use nonnegative amounts with up to two decimals.')
  if (savings && (!savingsAccount || isCoreRequiredAccount(savingsAccount) || !Number.isFinite(plan.accounts[savingsAccount])))
    throw Error('Choose an existing savings account.')
  if (invest && !Number.isFinite(plan.accounts.invest)) throw Error('Set up the investment account first.')
  const cuts = new Map(Object.entries(limits))
  if (!savings && !invest && !cuts.size) throw Error('Reduce a want or add a transfer to compare.')

  // Clamp independently to avoid drifting after a short month.
  const month = (n: number) => iso(addMonths(new Date(start), n))
  const dates = [start, month(1), month(2)]
  const end = shift(month(3), -1)
  const until = shift(end, 31)
  const coverage = coverageOf(plan.oneOffs)
  const planned = plan.planned.flatMap(p => {
    const limit = cuts.get(p.id)
    if (limit === undefined) return [p]
    if (!optionalIds.includes(p.id) || !p.active || p.type !== 'expense' || p.account !== account ||
        p.recurrence.kind === 'none' || p.overrides?.length || p.id.startsWith('goal-auto-'))
      throw Error('Select an optional recurring expense without exceptions on this account.')
    if (cents(limit) >= cents(p.amount)) throw Error('Enter a lower amount for ' + p.label + '.')
    const rows = expandPlanned(p, new Date(start), new Date(end), plan.settings)
    if (!rows.length || rows.some(t => covered(t, coverage, plan.anchor)))
      throw Error('Choose a period with upcoming, unposted payments for ' + p.label + '.')
    cuts.delete(p.id)
    return limitRule(p, start, end, limit)
  })
  if (cuts.size) throw Error('An expense has changed. Review the current plan.')

  const additions: Planned[] = []
  function add(to: string, amount: number, label: string, spendClass: 'savings' | 'investments') {
    if (!amount) return
    additions.push({
      id: ['extra', account, to, start].join('-'), type: 'transfer', active: true,
      from: account, to, amount, label, spendClass, start,
      recurrence: { kind: 'monthly_fixed', day: new Date(start).getUTCDate(), until: end }
    })
  }
  add(savingsAccount, savings, 'Extra savings', 'savings')
  add('invest', invest, 'Extra investment', 'investments')
  planned.push(...additions)
  if (new Set(planned.map(p => p.id)).size !== planned.length)
    throw Error('A schedule already exists for this change. Check Planned first.')

  const next = { ...plan, planned }
  const before = cashProjection(plan, from, until)
  const after = cashProjection(next, from, until)
  for (const rule of additions) {
    for (const date of dates) {
      const row = after.txs.filter(t => t.id === rule.id + '-' + date)
      if (row.length !== 1 || row[0].date !== date || row[0].type !== 'transfer' ||
          row[0].from !== account || row[0].to !== rule.to || row[0].amount !== rule.amount)
        throw Error('A proposed transfer conflicts with existing entries. Check the dates.')
    }
  }

  // Measure actual remaining allowances, including any purchases already
  // applied. Multiplying the cut by the number of occurrences overstates it.
  const expense = (view: Projection) => view.txs.reduce((sum, t) =>
    t.type === 'expense' && t.account === account && t.date >= start && t.date <= end ? sum + cents(t.amount) : sum, 0)
  const freed = euros(expense(before) - expense(after))
  if (freed < 0) throw Error('Check for overlapping budgets before reducing expenses.')
  const accounts = cashKeys.map(key => ({
    account: key, before: position(before, key, reserve), after: position(after, key, reserve)
  }))
  const view = cashProjection(next, start, until)
  const guard = position(view, account, reserve)
  // Day-end balances can hide an overdraft if a transfer clears before
  // payroll. On transfer days, test every debit before crediting inflows.
  let clearingRisk: { date: string; gap: number } | undefined
  if (additions.length && !guard.cautiousGap) {
    for (const date of dates) {
      let available = cents(guard.cautiousOpening)
      for (const t of view.txs) {
        if (t.date > date || uncertain(t)) continue
        const delta = signed(t, account)
        if (t.date < date || delta < 0) available += delta
      }
      if (available < cents(reserve)) {
        clearingRisk = { date, gap: euros(cents(reserve) - available) }
        break
      }
    }
  }
  const blocked = additions.length > 0 && (guard.cautiousGap > 0 || !!clearingRisk)
  return { next, end, until, dates, freed, accounts, guard, clearingRisk, blocked }
}
