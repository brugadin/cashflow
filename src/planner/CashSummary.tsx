import React from 'react'
import { fmtEUR, OneOff, Planned } from './model'
import { cents, Coverage, euros, signed, status, variableScenario } from './ledger'

type Day = { date: string; personal?: number; shared?: number }
type Props = {
  days: Day[]
  entries: OneOff[]
  history: OneOff[]
  coverage: Coverage
  anchor: string
  planned: Planned[]
  superseded: OneOff[]
}
const cash = (day: Day) => cents(day.personal || 0) + cents(day.shared || 0)
const money = (amount: number) => fmtEUR(euros(amount))
const movement = (amount: number) => amount > 0 ? '+' + money(amount) : money(amount)
const labels = ['Posted', 'Manual', 'Scheduled', 'Estimated'] as const

export function CashSummary({ days, entries, history, coverage, anchor, planned, superseded }: Props) {
  if (!days.length) return null
  const start = days[0].date, end = days[days.length - 1].date
  const byDay = new Map<string, OneOff[]>()
  const totals = { Posted: 0, Manual: 0, Scheduled: 0, Estimated: 0 }
  let allowances = 0
  for (const t of entries) {
    if (t.date < start || t.date > end) continue
    const list = byDay.get(t.date) || []
    list.push(t)
    byDay.set(t.date, list)
    const amount = signed(t, 'personal') + signed(t, 'shared')
    totals[status(t)] += amount
    if (t.date >= anchor && t.source === 'estimate' && t.type === 'expense' &&
        /^(groceries|wants)\b/i.test(t.budgetCategory || t.label)) allowances -= amount
  }
  const last = cash(days[days.length - 1])
  const opening = last - Object.values(totals).reduce((a,b) => a+b, 0)
  const scenario = variableScenario(history, coverage, anchor, start, end)
  const notes = planned.filter(p => !p.active && p.type === 'income' &&
    /\b(cao|recognition premium|gross|bruto)\b/i.test(p.label) && p.start >= anchor)
  const ranges = Object.entries(coverage)
  const hidden = superseded.filter(t => t.date >= start && t.date <= end)
  const partial = Array.from(new Set(ranges.filter(([,r]) =>
    new Date(Date.parse(r.last)+86400000).getUTCDate() !== 1).map(([,r]) => r.last.slice(0,7))))
  return (
    <div className="text-xs text-gray-600 space-y-2 border-t pt-3">
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        <strong className="text-gray-900">Bank cash · Personal + Shared</strong>
        <span>Opening {money(opening)}</span>
        {labels.map(label => totals[label] !== 0 && <span key={label}>{label} net {money(totals[label])}</span>)}
        <strong className="text-gray-900">Closing {money(last)}</strong>
      </div>
      {ranges.length > 0 && <div>
        Posted transactions · {ranges.map(([k,r]) => k + ' ' + r.first + ' to ' + r.last).join(' · ')}.
        {partial.length > 0 && ' Partial ' + partial.join(', ') + '.'}
        {' '}Last balances carried to {anchor}. Investments excluded.
      </div>}
      {end >= anchor && <div>
        {days.length > 92 && <strong>Approximate long-range forecast. </strong>}
        Recurring dates and amounts are estimates. One-offs are scheduled unless marked estimated.
        {' '}Only items in the plan are included.
        {scenario && <div className="mt-1">
          Variable spending · {money(scenario.estimate)} over the forecast at the last {scenario.months} full months’ rate,
          replacing {money(allowances)} in allowances. Scenario closing cash {money(last + allowances - scenario.estimate)}.
          {' '}Based on identified groceries, wants and tagged retail payments. Unscheduled card payments and other missing costs can reduce this balance.
        </div>}
      </div>}
      {notes.length > 0 && <div className="border-l-2 border-amber-400 pl-2">
        <strong>Gross scenarios only · excluded until net payroll is confirmed</strong>
        {notes.map(p => <div key={p.id}>{/recognition/i.test(p.label) ? p.start.slice(0,7) : p.start}
          {' · '}{p.label} · {fmtEUR(p.amount)}</div>)}
      </div>}
      {hidden.length > 0 && <details><summary className="cursor-pointer">{hidden.length} manual {hidden.length === 1 ? 'entry' : 'entries'} in bank history excluded for review</summary>
        {hidden.map(t => <div key={t.id}>{t.date} · {t.label} · {fmtEUR(t.amount)}</div>)}
      </details>}
      <details>
        <summary className="cursor-pointer font-medium text-gray-800">Daily balances and transactions ({days.length} {days.length === 1 ? 'day' : 'days'})</summary>
        <p className="mt-1">Each date shows the closing balances. The rows below it show each transaction’s effect on bank cash.</p>
        <p className="mt-1 text-gray-600 sm:hidden">Swipe the table sideways to see every column.</p>
        <div className="max-h-72 max-w-full overflow-auto mt-2" role="region" aria-label="Daily balance and transaction table" tabIndex={0}>
          <table className="w-full min-w-[24rem] text-right tabular-nums text-xs">
            <thead className="sticky top-0 bg-white"><tr><th className="text-left">Date</th><th>Personal</th><th>Shared</th><th>Bank cash</th></tr></thead>
            <tbody>{days.map(d => <React.Fragment key={d.date}>
              <tr className="bg-gray-50 border-t"><td className="py-1 text-left">{d.date}</td>
                <td>{fmtEUR(d.personal || 0)}</td><td>{fmtEUR(d.shared || 0)}</td><td>{money(cash(d))}</td></tr>
              {(byDay.get(d.date) || []).map(t => {
                const personal = signed(t, 'personal'), shared = signed(t, 'shared')
                return <tr key={t.id}>
                  <td className="text-left break-words py-2 min-w-32">{status(t)} · {t.treatment || t.budgetCategory || t.type} · {t.label}
                    {t.type === 'transfer' && ' · ' + t.from + ' → ' + t.to}
                    {!personal && !shared && ' · ' + fmtEUR(t.amount)}</td>
                  <td className="whitespace-nowrap px-1">{personal ? movement(personal) : '—'}</td>
                  <td className="whitespace-nowrap px-1">{shared ? movement(shared) : '—'}</td>
                  <td className="whitespace-nowrap">{movement(personal + shared)}</td>
                </tr>
              })}
            </React.Fragment>)}</tbody>
          </table>
        </div>
      </details>
    </div>
  )
}
