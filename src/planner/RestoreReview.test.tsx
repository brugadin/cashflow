// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { readBackup } from './backup'
import { RestoreReview } from './RestoreReview'

const bill = { id: 'bank-1', label: 'Bill', type: 'expense', account: 'personal', date: '2027-01-03', amount: 20 }
const raw = {
  version: 'tacp.v3', balancesStart: '2027-01-13', dateRange: { start: '2027-01-13', end: '2027-01-31' },
  uiPrefs: { showCats: {}, showScens: {} }, settings: {}, goals: [], planned: [],
  budgetActuals: [{ id: 'groceries', category: 'Groceries', date: '2027-01-18', amount: 15 }],
  accounts: { personal: 250, shared: 50 }, oneOffs: [bill, { ...bill, id: 'bank-2', date: '2027-01-12' }]
}
const current = readBackup(JSON.stringify(raw))
const incoming = readBackup(JSON.stringify({ ...raw, accounts: { ...raw.accounts, personal: 220 },
  oneOffs: [bill, { ...bill, id: 'bank-3', date: '2027-01-08' },
    { ...bill, id: 'manual', label: 'Estimated invoice', matchedBankId: 'bank-1' },
    { id: 'move', type: 'transfer', date: '2027-01-05', from: 'personal', to: 'shared', label: 'Reserve', amount: 15 }]
}))
const host = document.createElement('main')
let root: ReturnType<typeof createRoot>
const apply = vi.fn(async () => {})
const cancel = vi.fn()
const render = (saved = current, backup = incoming) => act(() => root.render(
  <RestoreReview current={saved} incoming={backup} onApply={apply} onCancel={cancel} />
))
const button = (label: string) => Array.from(host.querySelectorAll('button')).find(b => b.textContent === label)!
beforeEach(() => {
  ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
  vi.clearAllMocks()
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

it('focuses the review, warns about newer postings and unmatched transfers, and keeps the plan by default', () => {
  render()
  expect(document.activeElement).toBe(host.querySelector('h2'))
  expect(host.textContent).toContain('1 removed · 1 changed · 3 added')
  expect(host.textContent).toContain('New postings (1)')
  expect(host.textContent).toContain('Newer saved history for personal through 2027-01-12')
  expect(host.textContent).toContain('Unmatched transfers in bank history (1)')
  expect(host.textContent).toContain('Entries and estimates excluded by bank history (1)')
  expect(host.querySelector('tbody')?.textContent).toContain('Matched to postings01')
  act(() => button('Keep current plan').click())
  expect(cancel).toHaveBeenCalledOnce()
  expect(apply).not.toHaveBeenCalled()
})

it('explains v2 preservation and blocks replacement after another change', () => {
  const file = readBackup(JSON.stringify({ ...raw, version: 'tacp.v2' }))
  render(current, file)
  expect(host.textContent).toContain('v2 backup keeps')
  expect(host.textContent).toContain('0 removed · 0 changed · 0 added')
  render({ ...current, accounts: { ...current.accounts, shared: 33 } }, file)
  expect(button('Replace with backup').disabled).toBe(true)
  expect(host.textContent).toContain('Your saved plan changed')
  expect(apply).not.toHaveBeenCalled()
})

it('prevents a second action during restore and surfaces a failed verification', async () => {
  let reject!: (e: Error) => void
  apply.mockImplementationOnce(() => new Promise<void>((_, fail) => { reject = fail }))
  render()
  act(() => button('Replace with backup').click())
  expect(button('Restoring…').disabled).toBe(true)
  expect(button('Keep current plan').disabled).toBe(true)
  act(() => host.querySelector('dialog')!.dispatchEvent(new Event('cancel', { cancelable: true })) && undefined)
  expect(cancel).not.toHaveBeenCalled()
  await act(async () => reject(new Error('Verification failed')))
  expect(host.querySelector('[role=alert]')?.textContent).toBe('Verification failed')
  expect(button('Keep current plan').disabled).toBe(false)
  expect(apply).toHaveBeenCalledOnce()
})
