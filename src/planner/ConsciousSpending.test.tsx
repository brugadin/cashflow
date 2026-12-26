// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { ConsciousSpending } from './ConsciousSpending'
import { fmtEUR, type OneOff } from './model'

const start = '2031-02-01', end = '2031-02-28'
const payment = (id: string, label: string, amount: number, source: OneOff['source'], date = start): OneOff =>
  ({ id, label, amount, source, date, type: 'expense', account: 'personal' })
const entries = [
  payment('rent', 'Mortgage', 500, 'estimate'),
  payment('food', 'Groceries', 300, 'manual'),
  payment('fun', 'Cinema', 100, 'scheduled'),
  payment('first', 'PayPal', 50, 'bank'),
  payment('second', 'PayPal', 50, 'bank', end),
  payment('card', 'Credit card repayment', 200, 'estimate'),
]

const host = document.createElement('main')
let root: ReturnType<typeof createRoot>
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

function mount(rows = entries) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  document.body.appendChild(host)
  root = createRoot(host)
  const plan = vi.fn()
  let saved: Record<string, string> = {}
  const save = vi.fn(async (next: Record<string, string>) => {
    saved = next
    render()
  })
  function render() {
    root.render(<ConsciousSpending entries={rows} start={start} end={end} goalAccounts={[]}
      overrides={saved} onSave={save} disabled={false} onPlan={plan} />)
  }
  act(render)
  return { plan, save, reload: () => act(() => {
    root.unmount()
    root = createRoot(host)
    render()
  }) }
}

function button(name: string) {
  const el = Array.from(host.querySelectorAll('button')).find(b =>
    b.textContent?.startsWith(name) || b.getAttribute('aria-label') === name)
  expect(el, name).toBeDefined()
  return el!
}
const click = (name: string) => act(async () => { button(name).click() })
function choose(value: string) {
  const select = host.querySelector('select')!
  act(() => {
    select.value = value
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

it('explains priorities, switches to categories and reconciles card repayments outside the percentages', async () => {
  const { save, plan } = mount()
  expect(button('Priorities').getAttribute('aria-pressed')).toBe('true')
  expect(host.querySelector('strong')?.textContent).toBe(fmtEUR(1000))
  expect(host.textContent).toContain('Recorded ' + fmtEUR(400))
  expect(host.textContent).toContain('Planned ' + fmtEUR(600))
  expect(button('Debt payments').textContent).toContain(fmtEUR(500))
  expect(button('Debt payments').textContent).toContain('50.0%')
  expect(button('Living costs').textContent).toContain('30.0%')
  expect(button('Needs review').textContent).toContain('2 to check')
  await click('Categories')
  expect(button('Categories').getAttribute('aria-pressed')).toBe('true')
  expect(button('Housing').textContent).toContain(fmtEUR(500))
  await click('Housing')
  expect(host.querySelector('[aria-label="Housing entries"]')?.textContent).toContain('Mortgage')
  expect(host.textContent).toContain('Estimated')
  expect(button('Card repayments').textContent).toContain(fmtEUR(200))
  expect(button('Card repayments').textContent).not.toContain('%')
  expect(host.textContent).toContain(fmtEUR(1200))
  await click('Card repayments')
  expect(button('Housing').getAttribute('aria-expanded')).toBe('false')
  const card = host.querySelector('[aria-label="Card repayments entries"]')!
  expect(card.textContent).toContain('Credit card repayment')
  expect(card.querySelector('button')).toBeNull()
  await click('Adjust wants')
  expect(plan).toHaveBeenCalledOnce()
  expect(save).not.toHaveBeenCalled()
})

it('corrects one payment, restores the saved selection after remount and returns to automatic grouping', async () => {
  const { save, reload } = mount()
  const change = 'Change category for PayPal on ' + end
  await click('Needs review')
  await click(change)
  expect(button('Save category').disabled).toBe(true)
  choose('Groceries')
  expect(save).not.toHaveBeenCalled()
  await click('Save category')
  expect(save).toHaveBeenCalledOnce()
  expect(Object.values(save.mock.calls[0][0])).toEqual(['Groceries'])
  expect(host.querySelector('[role="status"]')?.textContent).toContain('Groceries')
  expect(button('Needs review').textContent).toContain('1 to check')
  expect(button('Living costs').textContent).toContain(fmtEUR(350))
  reload()
  await click('Categories')
  await click('Groceries')
  expect(button('Groceries').textContent).toContain(fmtEUR(350))
  await click(change)
  expect(host.querySelector('select')?.value).toBe('Groceries')
  choose('')
  await click('Save category')
  expect(save).toHaveBeenLastCalledWith({})
  expect(host.querySelector('[role="status"]')?.textContent).toContain('Automatic')
  expect(button('Needs review').textContent).toContain('2 to check')
  expect(button('Groceries').textContent).toContain(fmtEUR(300))
  expect(host.querySelector('strong')?.textContent).toBe(fmtEUR(1000))
})

it('keeps an unsaved choice editable on failure and lets the user cancel without changing totals', async () => {
  const { save } = mount()
  save.mockRejectedValueOnce(new Error('Could not verify the category'))
  await click('Needs review')
  await click('Change category for PayPal on ' + start)
  choose('Transport')
  await click('Save category')
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('Could not verify')
  expect(host.querySelector('[role="status"]')).toBeNull()
  expect(host.querySelector('select')?.value).toBe('Transport')
  expect(button('Save category').disabled).toBe(false)
  await click('Cancel')
  expect(host.querySelector('[role=alert]')).toBeNull()
  expect(host.querySelector('select')).toBeNull()
  expect(button('Needs review').textContent).toContain(fmtEUR(100))
  expect(save).toHaveBeenCalledOnce()
})

it('keeps a repayment visible even when the period has no spending', () => {
  mount([payment('payment', 'Credit card repayment', 125.43, 'scheduled')])
  expect(host.textContent).toContain('No spending or allocations')
  expect(button('Card repayments').textContent).toContain(fmtEUR(125.43))
  expect(host.textContent).not.toContain('%')
})
