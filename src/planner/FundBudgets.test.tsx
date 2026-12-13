import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import type { Goal } from '@/lib/goals'
import { fmtEUR, type OneOff } from './model'
import { FundBudgets } from './FundBudgets'

const goal: Goal = { id:'trip', name:'Trip', accountId:'travel', targetDate:'2028-04-01',
  priority:3, startingBalance:0, targetAmount:500, allowBorrowFrom:false }
const accounts = { personal:550, shared:100, travel:0 }
const days = [
  { date:'2028-03-26', personal:-100, travel:0 },
  { date:'2028-03-27', personal:50, travel:500 },
  { date:'2028-04-01', personal:10, travel:500 },
  { date:'2028-04-17', personal:-45, travel:200 },
  { date:'2028-05-01', personal:-200, travel:0 },
]
const txs: OneOff[] = [{ id:'move', date:'2028-03-27', label:'Reserve', amount:500, type:'transfer', from:'personal', to:'travel' }]

it('separates planned savings from the opening balance and shows the funding account low through the due month', () => {
  const html = renderToStaticMarkup(<FundBudgets goals={[goal]} accounts={accounts} forecast={{days,txs}} />)
  expect(html).toContain('Opening balance ' + fmtEUR(0))
  expect(html).toContain(fmtEUR(500) + ' projected')
  expect(html).toContain('2028-03-27 · Planned transfer')
  expect(html).toContain('Personal shortfall after planned transfers · ' + fmtEUR(45) + ' on 2028-04-17')
  expect(html).not.toContain('2028-05-01')
})

it('does not present a past deadline or an unknown future balance as funded', () => {
  const html = renderToStaticMarkup(<FundBudgets goals={[{...goal, targetDate:'2025-01-01'}, {...goal, accountId:'unknown'}]}
    accounts={accounts} forecast={{days,txs}} />)
  expect(html).toBe('')
})
