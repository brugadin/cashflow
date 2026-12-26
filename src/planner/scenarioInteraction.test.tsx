// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it } from 'vitest'
import type { Plan } from './changes'
import { defaultSettings, fmtEUR } from './model'
import { Scenarios } from './Scenarios'

const start = '2027-01-21'
const plan: Plan = {
  accounts: { personal: 100, shared: 200, ski: 0 }, settings: defaultSettings, anchor: start,
  planned: [], budgetActuals: [],
  oneOffs: [
    { id: 'save', label: 'Ski fund', date: start, type: 'transfer', from: 'personal', to: 'ski', amount: 120 },
    { id: 'pay', label: 'Salary', date: '2027-01-25', type: 'income', account: 'personal', amount: 500 },
    { id: 'fee', label: 'Fee', date: '2027-01-26', type: 'expense', account: 'personal', amount: 90 }
  ]
}
const original = JSON.stringify(plan)
const host = document.createElement('main')
let root: ReturnType<typeof createRoot>
beforeEach(() => {
  ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root.render(<Scenarios plan={plan} start={start} end="2027-01-24" floor={50} />))
  host.querySelector('summary')!.click()
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  expect(JSON.stringify(plan)).toBe(original)
})
const comparison = () => host.querySelector('[aria-label="Scenario comparison"]')
const click = (label: string) => act(() => {
  Array.from(host.querySelectorAll('button')).find(b => b.textContent === label)!.click()
})
const input = (type: string, value: string) => act(() => {
  const field = host.querySelector<HTMLInputElement>('input[type=' + type + ']')!
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value)
  field.dispatchEvent(new Event('input', { bubbles: true }))
})

it('previews a purchase on Shared, clears stale results and resets all fields', () => {
  const account = host.querySelector('select')!
  act(() => {
    account.value = 'shared'
    account.dispatchEvent(new Event('change', { bubbles: true }))
  })
  input('number', '151.01')
  click('Compare balances')
  const accounts = comparison()!.querySelectorAll('article')
  expect(accounts[0].textContent).toContain('Personal')
  expect(accounts[1].textContent).toContain('Shared')
  expect(accounts[1].textContent).toContain(fmtEUR(48.99))
  expect(accounts[1].textContent).toContain('Gap ' + fmtEUR(1.01))
  expect(comparison()!.textContent).toContain('1 Feb 2027')
  input('number', '5')
  expect(comparison()).toBeNull()
  click('Compare balances')
  click('Reset')
  expect(comparison()).toBeNull()
  expect(account.value).toBe('personal')
  expect(host.querySelector<HTMLInputElement>('input[type=number]')!.value).toBe('')
})

it('checks dates, shows the low after a delayed salary and the temporary gap in a savings goal', () => {
  click('Delay income')
  input('date', '2027-01-25')
  click('Compare balances')
  expect(host.querySelector('[role=alert]')!.textContent).toContain('26 Jan 2027')
  input('date', '2027-01-29')
  click('Compare balances')
  expect(comparison()!.textContent).toContain(fmtEUR(-110))
  expect(comparison()!.textContent).toContain('26 Jan 2027')
  click('Move a transfer')
  expect(comparison()).toBeNull()
  input('date', '2027-02-09')
  click('Compare balances')
  const text = comparison()!.textContent
  expect(text).toContain('8 Feb 2027 · ' + fmtEUR(120) + ' → ' + fmtEUR(0))
  expect(text).toContain('9 Feb 2027 · ' + fmtEUR(120) + ' → ' + fmtEUR(120))
  click('Reset')
  expect(comparison()).toBeNull()
  expect(host.querySelector<HTMLInputElement>('input[type=date]')!.value).toBe(start)
})
