import React from 'react'
import type { Goal } from '@/lib/goals'
import { fmtEUR, type AccountsMap, type OneOff } from './model'
import { isPosted } from './ledger'

type Day = { date: string } & Record<string, unknown>
type Props = {
  goals: Goal[]
  accounts: AccountsMap
  forecast: { days: Day[], txs: OneOff[] }
}

// These are existing movements in the simulation. Never deduct them again as expenses.
export function FundBudgets({ goals, accounts, forecast: { days, txs } }: Props) {
  const funds = goals.map(goal => {
    const { accountId, targetDate, targetAmount } = goal
    if (!targetDate || ['personal', 'shared', 'invest'].includes(accountId)) return null
    const due = days.find(d => d.date === targetDate)
    if (!due || typeof due[accountId] !== 'number') return null
    const deposits = txs.filter(t => t.type === 'transfer' && t.to === accountId &&
      t.date <= targetDate && !isPosted(t))
    const sources = [...new Set(deposits.map(t => t.from).filter((id): id is string =>
      id === 'personal' || id === 'shared'))]
    return (
      <div key={goal.id} className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
        <div className="flex flex-wrap justify-between gap-1 font-medium">
          <span>{goal.name}</span>
          <span className="min-w-0 tabular-nums">{fmtEUR(Number(due[accountId]))} projected of {fmtEUR(targetAmount)} by {targetDate}</span>
        </div>
        <div className="text-xs text-gray-600">Opening balance {fmtEUR(accounts[accountId] ?? 0)} on {days[0].date}</div>
        {deposits.map(t => <div key={t.id} className="text-sm">{t.date} · Planned transfer of {fmtEUR(t.amount)} from {t.from}</div>)}
        {sources.map(id => {
          const first = deposits.find(t => t.from === id)!.date
          const low = days.filter(d => d.date >= first && d.date.slice(0,7) <= targetDate.slice(0,7))
            .reduce<Day | undefined>((min, d) => Number(d[id]) < Number(min?.[id] ?? 0) ? d : min, undefined)
          if (!low) return null
          return <div key={id} className="text-sm text-red-700">
            {id === 'personal' ? 'Personal' : 'Shared'} shortfall after planned transfers · {fmtEUR(-Number(low[id]))} on {low.date}
          </div>
        })}
      </div>
    )
  }).filter(Boolean)
  if (!funds.length) return null
  return (
    <section className="min-w-0 space-y-3 rounded border border-blue-200 bg-blue-50/50 p-3">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-blue-800">Savings targets · Next 12 months</h4>
      {funds}
      <p className="text-xs text-gray-600">Transfers reduce available cash. Monthly spending totals exclude them.</p>
    </section>
  )
}
