import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { BulkReview } from './BulkReview'
import type { Plan } from './changes'
import { defaultSettings, fmtEUR } from './model'

const today = '2027-01-30'
const plan: Plan = {
  anchor: today, accounts: { personal: 500, shared: 100 }, settings: defaultSettings,
  planned: [{ id: 'rent', type: 'expense', label: 'Rent', account: 'shared', start: '2027-01-31',
    amount: 80, active: true, recurrence: { kind: 'monthly_fixed', day: 31 } }],
  budgetActuals: [{ id: 'fruit', date: today, category: 'Food', label: 'Fruit', amount: 5, account: 'personal' }],
  oneOffs: [
    { id: 'bill', type: 'expense', account: 'personal', date: today, label: 'Utility estimate', amount: 24 },
    ...['bank-1', 'bank-2'].map(id => ({
      id, type: 'expense' as const, source: 'bank' as const, account: 'personal', date: '2027-01-29',
      amount: 24, label: 'Posted bill'
    }))
  ]
}

it('offers scheduled, one-off and budget entries without exposing posted rows as editable items', () => {
  const save = vi.fn()
  const html = renderToStaticMarkup(<BulkReview plan={plan} today={today} onSave={save} disabled={false} />)
  expect(html).toContain('<details')
  expect(html).toContain('2027-01-31')
  expect(html).toContain('2027-02-28')
  expect(html).toContain(fmtEUR(80))
  expect(html).toContain('Fruit')
  expect(html).toContain('Utility estimate')
  expect(html).toContain('2 possible matches')
  expect(html).not.toContain('Posted bill')
  expect(html.match(/type="checkbox"/g)).toHaveLength(4)
  expect(html).not.toContain('Save changes')
  expect(save).not.toHaveBeenCalled()
})

it('keeps unsynced plans read-only and explains an empty review window', () => {
  const locked = renderToStaticMarkup(<BulkReview plan={plan} today={today} onSave={vi.fn()} disabled />)
  expect(locked).toContain('Editing is paused')
  expect(locked.match(/<input type="checkbox"[^>]*disabled/g)).toHaveLength(4)
  const empty = { ...plan, planned: [], budgetActuals: [], oneOffs: [] }
  const html = renderToStaticMarkup(<BulkReview plan={empty} today={today} onSave={vi.fn()} disabled={false} />)
  expect(html).toContain('No entries to review')
  expect(html).not.toContain('checkbox')
})
