import React from 'react'
import { measure, type Week } from './accuracy'
import { fmtEUR } from './model'
import { cashKeys } from './payday'

function rate(n: number, total: number) {
  return n + ' of ' + total + ' · ' + Number((100 * n / total).toFixed(1)) + '%'
}

function suggestion(m: ReturnType<typeof measure>) {
  if (m.missed && m.falseAlarms) return 'Compare scheduled dates with actual posting dates. Look for missing or duplicate bills.'
  if (m.missed) return 'Check for unplanned debits or income that arrived late in the missed periods.'
  if (m.falseAlarms) return 'Check whether a bill moved, a payment was counted twice or a warning prompted you to act.'
  if (m.changed) return 'Review the changes made after the forecast before adjusting your regular spending estimates.'
  if (m.bias && m.bias > 0) return 'Check whether recurring costs were higher than planned.'
  if (m.bias && m.bias < 0) return 'Check for costs that were lower or paid later than planned.'
  return 'Keep comparing new forecasts as more bank history becomes available.'
}

export function AccuracyReport({ weeks }: { weeks: Week[] }) {
  return <section aria-label="Seven-day forecast accuracy" className="min-w-0 space-y-3 text-sm text-slate-900">
    <div>
      <h3 className="font-semibold">7-day forecast accuracy</h3>
      <p className="text-xs text-slate-600">A shortfall means at least one closing balance below zero. Each check compares the original forecast with seven confirmed daily balances.</p>
    </div>
    <div className="grid min-w-0 gap-3 md:grid-cols-2">
      {cashKeys.map(account => {
        const m = measure(weeks, account)
        const correct = m.complete - m.missed - m.falseAlarms
        return <article key={account} className="min-w-0 space-y-2 rounded-lg border border-slate-200 bg-white p-3 [overflow-wrap:anywhere]">
          <h4 className="font-semibold">{account === 'personal' ? 'Personal' : 'Shared'}</h4>
          {m.complete ? <>
            <dl className="space-y-1.5 text-xs tabular-nums">
              <div className="flex flex-wrap justify-between gap-1 text-sm font-semibold">
                <dt>Shortfall prediction accuracy</dt><dd>{rate(correct, m.complete)}</dd>
              </div>
              <div className="flex flex-wrap justify-between gap-1">
                <dt>Periods with a shortfall</dt><dd>{rate(m.actual, m.complete)}</dd>
              </div>
              <div className="flex flex-wrap justify-between gap-1">
                <dt>Actual shortfalls missed</dt><dd className={m.missed ? 'font-semibold text-red-800' : ''}>
                  {m.actual ? rate(m.missed, m.actual) : 'No actual shortfalls'}
                </dd>
              </div>
              <div className="flex flex-wrap justify-between gap-1">
                <dt>Warnings that were false alarms</dt><dd>{m.predicted ? rate(m.falseAlarms, m.predicted) : 'No warnings'}</dd>
              </div>
              {m.medianError !== undefined && <div className="flex flex-wrap justify-between gap-1 border-t pt-2">
                <dt>Typical error in the lowest balance</dt><dd>{fmtEUR(m.medianError)}</dd>
              </div>}
              {m.bias !== undefined && <div className="flex flex-wrap justify-between gap-1">
                <dt>Average forecast bias</dt><dd>{m.bias > 0 ? '+' : ''}{fmtEUR(m.bias)}{m.bias > 0 ? ' too high' : m.bias < 0 ? ' too low' : ''}</dd>
              </div>}
            </dl>
            <p className="rounded-md bg-slate-50 p-2 text-xs">{suggestion(m)}</p>
          </> : <p className="text-slate-600">No complete comparisons yet. All seven daily balances are needed for this account.</p>}
          {weeks.length > 0 && <p className="text-xs text-slate-600">Incomplete periods excluded · {m.incomplete}
            {m.complete > 0 && <> · Plan changed in {m.changed} of {m.complete} complete periods</>}</p>}
        </article>
      })}
    </div>
    {weeks.length > 0 && <p className="text-xs text-slate-600">Accuracy counts both correctly predicted shortfalls and correctly predicted periods without one. Typical error is the median absolute difference between the two lows. Bias is the average predicted low minus the actual low.</p>}
  </section>
}
