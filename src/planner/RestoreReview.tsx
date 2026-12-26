import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { sameJSON } from '../lib/equality'
import type { readBackup } from './backup'
import { covered, isPosted, ledger, type Actual } from './ledger'
import { addDays, fmtEUR, iso, recurrenceSummary, type OneOff } from './model'
import { expandPlanned } from './sim'

type Snapshot = ReturnType<typeof readBackup>
type Props = { current: Snapshot, incoming: Snapshot, onApply: () => Promise<void>, onCancel: () => void }
type Item = { value: unknown, describe: () => string }
const describe = (t: OneOff) => [t.date, t.label, fmtEUR(t.amount),
  t.type === 'transfer' ? t.from + ' → ' + t.to : t.account, t.matchedBankId && 'Matched'].filter(Boolean).join(' · ')

function inspect(plan: Snapshot) {
  const manual: Actual[] = plan.extra?.budgetActuals ?? []
  const anchor = plan.extra?.balancesStart ?? ''
  const book = ledger(plan.oneOffs, manual, plan.planned, anchor)
  const posted = plan.oneOffs.filter(isPosted)
  const items = new Map<string, Item>()
  for (const [id, balance] of Object.entries(plan.accounts))
    items.set('account/' + id, { value: balance, describe: () => id + ' · ' + fmtEUR(Number(balance)) })
  for (const t of plan.oneOffs)
    items.set('entry/' + t.id, { value: t, describe: () => (isPosted(t) ? 'Posted · ' : 'Entry · ') + describe(t) })
  for (const p of plan.planned)
    items.set('rule/' + p.id, { value: p, describe: () => [p.label, fmtEUR(p.amount), p.start, recurrenceSummary(p),
      p.active ? 'Active' : 'Off', p.account || p.from + ' → ' + p.to].join(' · ') })
  for (const a of manual)
    items.set('budget/' + a.id, { value: a, describe: () => [a.date, a.label || a.category, fmtEUR(a.amount), a.account].filter(Boolean).join(' · ') })
  for (const [i, g] of plan.goals.entries())
    items.set('goal/' + (g?.id ?? i), { value: g, describe: () => ['Goal', g?.name, fmtEUR(Number(g?.targetAmount || 0)), g?.targetDate].filter(Boolean).join(' · ') })

  const links = [...plan.oneOffs, ...manual, ...plan.planned.flatMap(p => p.overrides ?? [])]
    .filter(x => x.matchedBankId).length
  const hidden = [...book.superseded]
  // Keep the schedule review bounded even for backups with long histories.
  const last = Object.values(book.coverage).map(r => r.last).sort().pop()
  if (last) {
    const through = new Date(anchor > last ? anchor : last)
    for (const p of plan.planned) {
      for (const t of expandPlanned(p, addDays(through, -365), through, plan.settings)) {
        if (covered(t, book.coverage, anchor)) hidden.push(t)
      }
    }
  }
  const transfers = hidden.filter(t => t.type === 'transfer')
  return { items, posted, manual, links, hidden, transfers, coverage: book.coverage }
}

function differences(current: Snapshot, incoming: Snapshot) {
  const saved = inspect(current)
  const file = inspect({ ...incoming, extra: incoming.extra ?? current.extra })
  const ids = new Set(saved.posted.map(t => t.id))
  const postings = file.posted.filter(t => !ids.has(t.id))
  const removed: Item[] = [], changed: { old: Item, next: Item }[] = [], added: Item[] = []
  for (const [id, old] of saved.items) {
    const next = file.items.get(id)
    if (!next) removed.push(old)
    else if (!sameJSON(old.value, next.value)) changed.push({ old, next })
  }
  for (const [id, item] of file.items) if (!saved.items.has(id)) added.push(item)
  const older = Object.entries(saved.coverage).filter(([id, r]) => (file.coverage[id]?.last ?? '') < r.last)
  return { saved, file, postings, removed, changed, added, older }
}

function List({ title, rows }: { title: string, rows: (() => string)[] }) {
  const [open, setOpen] = useState(false)
  if (!rows.length) return null
  return <details className="border-b py-1" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer py-1.5 font-medium">{title} ({rows.length})</summary>
    {open && <ul className="divide-y text-xs text-slate-700">
      {rows.map((row, i) => <li className="py-2" key={i}>{row()}</li>)}
    </ul>}
  </details>
}

export function RestoreReview({ current, incoming, onApply, onCancel }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const title = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [initial] = useState(current)
  const stale = !sameJSON(initial, current)
  const { saved, file, postings, removed, changed, added, older } =
    useMemo(() => differences(current, incoming), [current, incoming])
  const extra = incoming.extra ?? current.extra
  const stats = [
    ['Opening date', current.extra?.balancesStart, extra?.balancesStart],
    ['Bank postings', saved.posted.length, file.posted.length],
    ['Other entries', current.oneOffs.length - saved.posted.length, incoming.oneOffs.length - file.posted.length],
    ['Schedules', current.planned.length, incoming.planned.length],
    ['Budget entries', saved.manual.length, file.manual.length],
    ['Goals', current.goals.length, incoming.goals.length],
    ['Matched to postings', saved.links, file.links],
    ['Excluded by bank history', saved.hidden.length, file.hidden.length],
    ['Unmatched transfers', saved.transfers.length, file.transfers.length]
  ]

  useEffect(() => {
    const modal = dialog.current!
    const focus = document.activeElement
    if (modal.showModal) modal.showModal()
    else modal.setAttribute('open', '')
    heading.current?.focus()
    return () => {
      modal.close?.()
      if (focus instanceof HTMLElement && focus.isConnected) focus.focus()
    }
  }, [])

  async function apply() {
    if (busy || stale) return
    setBusy(true)
    setError('')
    try { await onApply() }
    catch (e) { setError(e instanceof Error ? e.message : 'Restore could not be verified. Check your saved plan.') }
    finally { setBusy(false) }
  }

  return <dialog ref={dialog} aria-labelledby={title} aria-busy={busy}
    onCancel={e => { e.preventDefault(); if (!busy) onCancel() }}
    className="m-auto w-11/12 max-w-xl rounded-xl bg-white p-0 text-sm text-slate-900 shadow-xl backdrop:bg-slate-950/50">
    <div className="flex max-h-[90dvh] flex-col [overflow-wrap:anywhere]">
      <header className="border-b p-4">
        <h2 ref={heading} id={title} tabIndex={-1} className="text-lg font-semibold">Review backup before replacing your plan</h2>
        <p className="mt-1 text-slate-600">Restoring replaces the whole plan. Any newer work missing from the backup will be lost.</p>
      </header>
      <div tabIndex={0} role="region" aria-label="Backup differences" className="min-h-0 space-y-3 overflow-y-auto overscroll-contain p-4">
        <div className="rounded-lg bg-amber-50 p-3 text-amber-950">
          <strong>{removed.length} removed · {changed.length} changed · {added.length} added</strong>
          <p>{postings.length} new bank postings in the backup.</p>
          {older.map(([id, r]) => <p key={id}>Newer saved history for {id} through {r.last}. Backup ends {file.coverage[id]?.last ?? 'with no postings'}.</p>)}
        </div>
        <div>
          <List title="Saved work that would be removed" rows={removed.map(x => x.describe)} />
          <List title="Changed items · saved → backup" rows={changed.map(({ old, next }) => () => {
            const before = old.describe(), after = next.describe()
            return before !== after ? before + ' → ' + after : before + ' · Other details changed'
          })} />
          <List title="New postings" rows={postings.map(t => () => describe(t))} />
          <List title="All additions" rows={added.map(x => x.describe)} />
        </div>
        <table className="w-full table-fixed text-right text-xs tabular-nums">
          <thead><tr className="text-slate-600"><th className="w-1/2 text-left">Plan details</th><th>Saved</th><th>After restore</th></tr></thead>
          <tbody>{stats.map(([label, before, after]) => <tr key={label} className="border-t">
            <th scope="row" className="py-1.5 text-left font-normal">{label}</th><td>{before ?? '—'}</td><td>{after ?? '—'}</td>
          </tr>)}</tbody>
        </table>
        <div>
          <List title="Unmatched transfers in bank history" rows={file.transfers.map(t => () => describe(t))} />
          <List title="Entries and estimates excluded by bank history" rows={file.hidden.map(t => () => describe(t))} />
          <p className="mt-2 text-xs text-slate-600">A match replaces the estimate with a posting. Bank history can also hide entries without a match. Check those transfers separately. Schedule checks cover the last year through the later of the opening date and last posting.</p>
        </div>
        {!incoming.extra && <p className="rounded-md bg-blue-50 p-2">This v2 backup keeps your current opening date, date range, manual budget entries and display preferences.</p>}
        {incoming.extra && !sameJSON(current.extra?.dateRange, extra?.dateRange) && <p>New date range · {extra?.dateRange.start} – {extra?.dateRange.end}</p>}
        {incoming.extra && !sameJSON(current.extra?.uiPrefs, extra?.uiPrefs) && <p>Display preferences will change.</p>}
        <p className="text-xs text-slate-600">Backup settings apply temporarily. You can undo the restore during this session.</p>
      </div>
      <footer className="space-y-2 border-t p-3">
        {error && <p role="alert" className="text-red-800">{error}</p>}
        {stale && !busy && <p role="alert">Your saved plan changed. Keep it and reopen the backup for a fresh comparison.</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" disabled={busy} variant="outline" onClick={onCancel}>Keep current plan</Button>
          <Button type="button" disabled={busy || stale} onClick={apply}>{busy ? 'Restoring…' : 'Replace with backup'}</Button>
        </div>
      </footer>
    </div>
  </dialog>
}
