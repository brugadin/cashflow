import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { CashSummary } from './CashSummary'
import { fmtEUR, OneOff } from './model'

it('shows signed bank movements and the zero net effect of an internal transfer', () => {
  const date = '2026-09-10'
  const entries: OneOff[] = [
    { id:'bank-1', date, type:'expense', account:'personal', amount:8, label:'Lunch' },
    { id:'bank-2', date, type:'transfer', from:'personal', to:'shared', amount:25, label:'Move' },
  ]
  const html = renderToStaticMarkup(<CashSummary
    days={[{ date, personal:67, shared:25 }]} entries={entries} history={entries}
    coverage={{}} anchor="2026-09-11" planned={[]} superseded={[]} />)
  const cells = (label: string) => {
    const row = html.split('</tr>').find(row => row.includes(label))!
    return Array.from(row.matchAll(/<td[^>]*>(.*?)<\/td>/g), m => m[1]).slice(1)
  }
  expect(cells(date)).toEqual([67,25,92].map(fmtEUR))
  expect(cells('Lunch')).toEqual([fmtEUR(-8),'—',fmtEUR(-8)])
  expect(cells('Move')).toEqual([fmtEUR(-25),'+' + fmtEUR(25),fmtEUR(0)])
})
