import React, { useMemo } from 'react'
import type { Goal } from '@/lib/goals'
import { project, type Plan } from './changes'
import { cents, euros, isPosted, signed } from './ledger'
import { addMonths, fmtEUR, isIsoDate, iso } from './model'
import { niceDate } from './payday'

type Props = { plan: Plan; goals: Goal[]; start: string; end: string; onGoals: () => void }
const money = (amount: number) => fmtEUR(euros(amount))
const movement = (amount: number) => amount ? (amount > 0 ? '+' : '') + money(amount) : 'No change'

function outlook(plan: Plan, goals: Goal[], start: string, end: string) {
  if (!goals.length) return []
  const limit = iso(addMonths(new Date(start), 12))
  const through = goals.reduce((last, { targetDate }) =>
    isIsoDate(targetDate) && targetDate > last && targetDate <= limit ? targetDate : last, end)
  // Use the existing schedule, including its exceptions. A goal's contribution
  // setting must never be added again on top of its transfer.
  const { days, txs } = project(plan, plan.anchor, through)
  const closes = new Map(days.map(d => [d.date, d]))
  const posted = txs.filter(t => t.date <= start && isPosted(t))
  return goals.map(goal => {
    const { accountId: id, targetDate, targetAmount, startingBalance } = goal
    const target = cents(targetAmount)
    const tracked = Number.isFinite(plan.accounts[id])
    const hasStart = Number.isFinite(startingBalance)
    if (!id || (!tracked && !hasStart) || !Number.isSafeInteger(target) || target <= 0) {
      return <article key={goal.id} className="py-2">
        <h4 className="font-medium">{goal.name}</h4>
        <p className="text-xs text-amber-900">Choose an account with an opening balance and set a positive target in Goals.</p>
      </article>
    }

    // Missing accounts enter the simulation at zero. Use the goal's declared
    // opening amount only in that case, never as a minimum for a real account.
    const fallback = tracked ? 0 : cents(startingBalance)
    const recorded = (tracked ? cents(plan.accounts[id]) : fallback)
      + posted.reduce((sum, t) => sum + signed(t, id), 0)
    const at = (date: string) => cents(closes.get(date)?.[id] ?? 0) + fallback
    const projected = at(end)
    const gap = Math.max(0, target - projected)
    const pct = Math.max(0, Math.min(100, Math.floor(100 * recorded / target)))
    const due = isIsoDate(targetDate) && targetDate >= start && closes.has(targetDate)
      ? Math.max(0, target - at(targetDate)) : undefined
    return <article key={goal.id} className="min-w-0 space-y-1.5 py-2 text-xs tabular-nums">
      <div className="flex flex-wrap items-baseline justify-between gap-1">
        <h4 className="text-sm font-semibold">{goal.name}</h4>
        <span>{tracked ? 'Recorded' : 'Estimated'} {money(recorded)} of {money(target)} · {pct}%</span>
      </div>
      <progress className="block h-1.5 w-full accent-teal-700" aria-label={goal.name + ' progress'} value={pct} max={100} />
      {tracked && hasStart && <p>{movement(recorded - cents(startingBalance))} since the goal started</p>}
      {!tracked && <p className="text-amber-900">Using the goal’s starting amount. Check the missing account balance in Goals.</p>}
      <p>Projected by {niceDate(end)} · <b>{money(projected)}</b> ({movement(projected - recorded)}) · {gap ? money(gap) + ' left to save' : 'Target covered'}</p>
      {isIsoDate(targetDate) && <p className={due ? 'font-medium text-amber-900' : 'text-slate-600'}>
        {targetDate < start ? 'Review past target date' : due === undefined ? 'Beyond the 12-month forecast'
          : due ? money(due) + ' short at the deadline' : 'Projected to meet target'} · {niceDate(targetDate)}
      </p>}
      {goals.some(g => g.id !== goal.id && g.accountId === id) &&
        <p className="text-amber-900">This balance is also used by another goal.</p>}
    </article>
  })
}

export function GoalOutlook({ plan, goals, start, end, onGoals }: Props) {
  const rows = useMemo(() => outlook(plan, goals, start, end), [plan, goals, start, end])
  return <section aria-label="Savings goal outlook" className="min-w-0 rounded-lg border border-slate-200 px-3 py-2 text-sm [overflow-wrap:anywhere]">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">Am I getting closer to my goals?</h3>
      <button type="button" className="font-medium text-teal-800 underline" onClick={onGoals}>{rows.length ? 'Review goals' : 'Add a goal'}</button>
    </div>
    {!rows.length && <p className="mt-1 text-xs text-slate-600">Set a savings target to see your progress and the amount left to save.</p>}
    <div className="divide-y">{rows.slice(0, 2)}</div>
    {rows.length > 2 && <details className="border-t pt-1">
      <summary className="cursor-pointer font-medium">More goals ({rows.length - 2})</summary>
      <div className="divide-y">{rows.slice(2)}</div>
    </details>}
  </section>
}
