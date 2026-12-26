import React, { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { addDays, addMonths, fmtEUR, isIsoDate, iso, type OneOff } from './model'
import { candidates, matchesFor, project, stageChanges, type Change, type Plan } from './changes'

type Props = { plan: Plan, today: string, disabled: boolean, onSave: (next: Plan) => Promise<void> }
type Draft = Omit<Change, 'amount'> & { amount: string }
type Batch = { before: Plan, after: Plan }
type Days = ReturnType<typeof project>['days']
const field = 'block w-full min-w-0 max-w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900'
const account = (t: OneOff) => t.type === 'transfer' ? t.from + ' → ' + t.to : t.account
import {sameJSON as same} from '../lib/equality'

function low(days: Days, id: string) {
  let minimum: { amount: number, date: string } | undefined
  for (const day of days) {
    const amount = day[id]
    if (Number.isFinite(amount) && (!minimum || amount < minimum.amount)) minimum = { amount, date: day.date }
  }
  return minimum
}

function compare(batch: Batch, start: string, end: string) {
  const before = project(batch.before, start, end).days
  const after = project(batch.after, start, end).days
  if (!before.length || !after.length) throw Error('There are no projected balances for these dates.')
  return {
    ...batch, start, end,
    lows: Object.keys(batch.before.accounts).map(id => ({ id, before: low(before, id), after: low(after, id) }))
  }
}

export function BulkReview({ plan, today, onSave, disabled }: Props) {
  const [from, setFrom] = useState(() => iso(addDays(new Date(today), -7)))
  const [to, setTo] = useState(() => iso(addDays(new Date(today), 30)))
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [original, setOriginal] = useState<Plan>()
  const [preview, setPreview] = useState<ReturnType<typeof compare>>()
  const [undo, setUndo] = useState<Batch>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const min = iso(addMonths(new Date(today), -24))
  const max = iso(addMonths(new Date(today), 24))
  const valid = isIsoDate(from) && isIsoDate(to) && min <= from && from <= to && to <= max
  const source = original ?? plan
  const rows = useMemo(() => valid ? candidates(source, from, to) : [], [source, from, to, valid])
  const stale = original && !same(plan, original)
  const canUndo = undo && same(plan, undo.after)
  const locked = disabled || busy || !!stale

  function revise(next: Draft[]) {
    setOriginal(next.length ? source : undefined)
    setDrafts(next)
    setPreview(undefined)
    setError('')
    setNotice('')
  }

  function review() {
    setError('')
    try {
      const start = today > plan.anchor ? today : plan.anchor
      let end = iso(addDays(new Date(start), 90))
      const edits = drafts.map(draft => {
        const row = rows.find(r => r.key === draft.key)
        if (!row) throw Error('An entry changed. Clear the selection and try again.')
        const amount = Number(draft.amount)
        if (!draft.match) {
          if (!row.editable) throw Error('Select a posted transaction for ' + row.tx.label + '.')
          if (!isIsoDate(draft.date) || draft.date < min || draft.date > max)
            throw Error('Choose a valid date within two years of today for ' + row.tx.label + '.')
          if (!draft.amount.trim() || !Number.isFinite(amount)) throw Error('Enter an amount for ' + row.tx.label + '.')
          if (amount === row.tx.amount && row.tx.date === draft.date)
            throw Error('Change the date or amount for ' + row.tx.label + ', match it or deselect it.')
        }
        if (row.tx.date > end) end = row.tx.date
        if (draft.date > end) end = draft.date
        return { ...draft, amount }
      })
      const after = stageChanges(plan, edits)
      setPreview(compare({ before: plan, after }, start, end))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Check the selected entries and try again.')
    }
  }

  async function save(revert: boolean) {
    const batch = revert ? undo : preview
    if (locked || !batch || !same(plan, revert ? batch.after : batch.before)) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await onSave(revert ? batch.before : batch.after)
      setUndo(revert ? undefined : batch)
      revise([])
      setNotice(revert ? 'Previous plan restored and verified.' : 'Changes saved and verified.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not confirm the save. Check sync before trying again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <details className="min-w-0 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 [overflow-wrap:anywhere]">
      <summary className="cursor-pointer rounded-lg px-3 py-2.5 text-sm font-semibold text-slate-900">
        Review multiple entries
        {drafts.length > 0 && <span className="ml-2 font-normal text-blue-700">{drafts.length} selected</span>}
      </summary>
      <div className="min-w-0 space-y-3 border-t px-3 py-3" aria-busy={busy}>
        <p>Correct dates and amounts or match entries to posted transactions. Saving changes only your plan. Bank payments stay unchanged.</p>
        <fieldset disabled={busy || !!drafts.length} className="grid min-w-0 grid-cols-1 gap-2 min-[400px]:grid-cols-2 sm:max-w-sm">
          <label className="min-w-0">From<input className={field} type="date" min={min} max={max} value={from} onChange={e => setFrom(e.target.value)} /></label>
          <label className="min-w-0">Through<input className={field} type="date" min={min} max={max} value={to} onChange={e => setTo(e.target.value)} /></label>
        </fieldset>
        {!valid ? <p role="alert">Pick dates in order within two years of today.</p>
          : !rows.length ? <p>No entries to review in this period.</p>
          : <div className="max-h-96 divide-y overflow-y-auto rounded-md border" role="group" aria-label="Entries to review">
            {rows.map(row => {
              const { key, tx } = row
              const draft = drafts.find(d => d.key === key)
              const initial: Draft = { key, date: tx.date, amount: String(tx.amount), scope: 'once' }
              const update = (patch: Partial<Draft>) => revise(drafts.map(d => d.key === key ? { ...d, ...patch } : d))
              const matches = row.matchable ? matchesFor(source, row) : []
              const available = row.editable || matches.length > 0
              const cadence = row.futureAllowed && source.planned.find(p => p.id === row.id)?.recurrence.kind
              const monthEnd = cadence === 'monthly_eom' || cadence === 'monthly_lbd'
              return <div key={key} className={draft ? 'bg-blue-50/60' : ''}>
                <label className="flex min-h-11 cursor-pointer items-center gap-2 px-2 py-2">
                  <input type="checkbox" className="h-4 w-4 shrink-0" checked={!!draft} disabled={locked || !available}
                    onChange={e => revise(e.target.checked ? [...drafts, initial] : drafts.filter(d => d.key !== key))} />
                  <span className="min-w-0 flex-1">
                    <strong className="block text-slate-900">{tx.label}</strong>
                    {tx.date} · {account(tx)} · {row.recurring ? 'Recurring' : 'Once'}
                    {!!matches.length && <span className="block text-blue-700">{matches.length} possible {matches.length === 1 ? 'match' : 'matches'}</span>}
                    {!available && <span className="block">Read only</span>}
                  </span>
                  <span className="font-medium tabular-nums">{tx.type === 'income' ? '+' : tx.type === 'expense' ? '−' : ''}{fmtEUR(tx.amount)}</span>
                </label>
                {draft && <fieldset disabled={locked} className="min-w-0 space-y-2 px-2 pb-3">
                  <legend className="sr-only">Review {tx.label} on {tx.date}</legend>
                  {!!matches.length && <label className="block">Match a posted transaction
                    <select className={field} value={draft.match ?? ''} onChange={e => update({ ...initial, match: e.target.value || undefined })}>
                      <option value="">{row.editable ? 'Edit without matching' : 'Choose a posting'}</option>
                      {matches.map((t, i) => <option key={t.id} value={t.id} disabled={drafts.some(d => d.key !== key && d.match === t.id)}>
                        {i+1}. {t.date} · {fmtEUR(t.amount)} · {t.label}
                      </option>)}
                    </select>
                  </label>}
                  {draft.match ? <p>Only this occurrence will be matched. The posted transaction will count once.</p>
                    : row.editable && <>
                      <div className="grid min-w-0 gap-2 min-[400px]:grid-cols-2 sm:grid-cols-3">
                        <label className="min-w-0">Date<input className={field} type="date" min={min} max={max} disabled={monthEnd && draft.scope === 'future'}
                          value={draft.date} onChange={e => update({ date: e.target.value })} /></label>
                        <label className="min-w-0">Amount (€)<input className={field} type="number" step="0.01" min="0" inputMode="decimal"
                          value={draft.amount} onChange={e => update({ amount: e.target.value })} /></label>
                        {row.recurring && <label className="min-w-0 min-[400px]:col-span-2 sm:col-span-1">Apply to
                          <select className={field} value={draft.scope} onChange={e => {
                            const scope = e.target.value as Change['scope']
                            update({ scope, date: monthEnd && scope === 'future' ? tx.date : draft.date })
                          }}>
                            <option value="once">Only this occurrence</option>
                            {row.futureAllowed && <option value="future">This and future occurrences</option>}
                          </select>
                        </label>}
                      </div>
                      {draft.scope === 'future' && <p className="text-amber-900">
                        This also affects later occurrences outside the review period.
                        {monthEnd && ' The original month-end schedule stays in place. Choose only this occurrence to move the date.'}
                      </p>}
                    </>}
                </fieldset>}
              </div>
            })}
          </div>}
        {preview && !stale && <section className="space-y-2 rounded-md bg-slate-50 p-3" aria-label="Balance preview">
          <h4 className="font-semibold text-slate-900">Lowest closing balances · {preview.start} to {preview.end}</h4>
          <div className="grid grid-cols-3 gap-1 font-medium"><span>Account</span><span>Before</span><span>After</span></div>
          {preview.lows.map(row => <div key={row.id} className="grid grid-cols-3 gap-1 border-t pt-2 tabular-nums">
            <span className="capitalize">{row.id.replace(/_/g, ' ')}</span>
            {[row.before, row.after].map((point, i) => <div key={i}>
              {point ? <><strong className={point.amount < 0 ? 'text-red-700' : 'text-slate-900'}>{fmtEUR(point.amount)}</strong>
                <div>{point.date}</div></> : 'Unavailable'}
            </div>)}
          </div>)}
          {preview.lows.some(r => r.after && r.after.amount < 0) && <p className="text-red-700">At least one account is projected to go below zero.</p>}
        </section>}
        {stale && !busy && <p role="alert">Your plan changed. Cancel these edits and review the latest entries.</p>}
        {disabled && !busy && <p>Editing is paused until your plan is in sync.</p>}
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <span role="status">{busy ? 'Saving…' : drafts.length ? drafts.length + ' selected' : notice}</span>
          {drafts.length > 0 ? <>
            <Button type="button" variant="outline" disabled={busy} onClick={() => revise([])}>Cancel edits</Button>
            {preview ? <Button type="button" disabled={locked} onClick={() => save(false)}>Save changes</Button>
              : <Button type="button" disabled={locked} onClick={review}>Preview changes</Button>}
          </> : undo && (canUndo
            ? <Button type="button" variant="outline" disabled={locked} onClick={() => save(true)}>Undo last save</Button>
            : <span>Undo unavailable because your plan has changed.</span>)}
        </div>
      </div>
    </details>
  )
}
