import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { plannedFromGoal, type Goal } from '@/lib/goals'
import type { Plan } from './changes'
import { GoalOutlook } from './GoalOutlook'
import { defaultSettings, fmtEUR } from './model'

const start = '2027-01-15', end = '2027-01-24'
const plan: Plan = {
  accounts: { personal: 500, shared: 100, travel: 240 }, settings: defaultSettings,
  anchor: '2027-01-01', planned: [], budgetActuals: [], oneOffs: []
}
const goal: Goal = {
  id: 'trip', name: 'Holiday', accountId: 'travel', targetAmount: 400, targetDate: '2027-02-20',
  startingBalance: 300, priority: 2, allowBorrowFrom: false,
  autoContribution: { amount: 80, cadence: 'monthly', day: 20 }
}
const show = (plan: Plan, goals: Goal[]) => renderToStaticMarkup(
  <GoalOutlook plan={plan} goals={goals} start={start} end={end} onGoals={vi.fn()} />
)

it('shows real withdrawals below the starting amount and applies scheduled contributions once at each horizon', () => {
  const html = show({ ...plan, planned: [plannedFromGoal(goal, plan.anchor)!], oneOffs: [
    { id: 'bank-1', label: 'Tickets', date: start, account: 'travel', type: 'expense', amount: 40 }
  ] }, [goal])
  expect(html).toContain('Recorded ' + fmtEUR(200) + ' of ' + fmtEUR(400) + ' · 50%')
  expect(html).toContain(fmtEUR(-100) + ' since the goal started')
  expect(html).toContain('Projected by 24 Jan 2027')
  expect(html).toContain(fmtEUR(280) + '</b> (+' + fmtEUR(80) + ')')
  expect(html).toContain(fmtEUR(120) + ' left to save')
  expect(html).toContain(fmtEUR(40) + ' short at the deadline · 20 Feb 2027')
})

it('preserves a recorded zero, labels an assumed starting amount, and hides extra rows under a disclosure', () => {
  const idle = { ...goal, autoContribution: undefined }
  const orphan = { ...goal, id: 'orphan', accountId: 'course', name: 'Course' }
  const distant = { ...idle, id: 'far', name: 'Long term', accountId: 'shared', targetDate: '2037-01-01' }
  const html = show({ ...plan, accounts: { ...plan.accounts, travel: 0 },
    planned: [plannedFromGoal(orphan, plan.anchor)!] }, [idle, orphan, distant])
  expect(html).toContain('Recorded ' + fmtEUR(0))
  expect(html).toContain('(No change)')
  expect(html).toContain('Estimated ' + fmtEUR(300))
  expect(html).toContain(fmtEUR(380) + '</b> (+' + fmtEUR(80) + ')')
  expect(html).toContain('Projected to meet target')
  expect(html).toContain('More goals (1)')
  expect(html.split('<details')[1]).toContain('Beyond the 12-month forecast')
})

it('offers a setup path without inventing account balances or progress', () => {
  expect(show(plan, [])).toContain('Add a goal')
  const html = show(plan, [{ ...goal, accountId: '' }])
  expect(html).toContain('Review goals')
  expect(html).toContain('Choose an account')
  expect(html).not.toContain('Projected to meet target')
})
