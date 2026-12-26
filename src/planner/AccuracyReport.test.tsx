import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { AccuracyReport } from './AccuracyReport'
import type { Week } from './accuracy'
import { fmtEUR } from './model'
import { shift } from './payday'

const series = (low: number) => [100, 100, low, 100, 100, 100, 100]
const weeks: Week[] = [[-20, -30], [40, 45], [-30, 10], [25, -45], [-10, 10]].map(([predicted, actual], i) => ({
  start: shift('2027-01-01', i * 7), changed: i === 1,
  forecast: { personal: series(predicted), shared: series(20) },
  actual: { personal: series(actual), shared: series(25) }
}))

it('distinguishes actual shortfalls from warnings and shows low errors and signed bias per account', () => {
  const html = renderToStaticMarkup(<AccuracyReport weeks={weeks} />)
  const [, personal, shared] = html.split('<article')
  expect(personal).toContain('2 of 5 · 40%')
  expect(personal).toContain('1 of 2 · 50%')
  expect(personal).toContain('2 of 3 · 66.7%')
  expect(personal).toContain(fmtEUR(20))
  expect(personal).toContain('+' + fmtEUR(3) + ' too high')
  expect(personal).toContain('Plan changed in 1 of 5')
  expect(personal).toContain('missing or duplicate bills')
  expect(shared).toContain('5 of 5 · 100%')
  expect(shared).toContain('No actual shortfalls')
  expect(shared).toContain('No warnings')
  expect(shared).toContain(fmtEUR(-5) + ' too low')
  expect(html).not.toContain('NaN')
})

it('excludes incomplete accounts independently and withholds numerical results until the first complete check', () => {
  const partial = { ...weeks[0], actual: { personal: series(-12), shared: [10, 15] } }
  const [, personal, shared] = renderToStaticMarkup(<AccuracyReport weeks={[partial]} />).split('<article')
  expect(personal).toContain('1 of 1 · 100%')
  expect(shared).toContain('Incomplete periods excluded · 1')
  for (const html of [shared, renderToStaticMarkup(<AccuracyReport weeks={[]} />)]) {
    expect(html).toContain('No complete comparisons yet')
    expect(html).not.toMatch(/€|%|NaN/)
  }
})
