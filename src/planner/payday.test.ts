import {it,expect} from 'vitest'
import {defaultSettings,type OneOff} from './model'
import {paydaySummary,paydayWindow} from './payday'
import type {Plan} from './changes'
const today='2027-01-18'
function tx(id:string,amount:number,date:string,type:OneOff['type']='expense'):OneOff {
  return {id,label:id,date:'2027-01-'+date,amount,type,account:'personal'}
}
export const sample:Plan={anchor:today,settings:defaultSettings,accounts:{personal:620,shared:310},budgetActuals:[],planned:[],
  oneOffs:[tx('Groceries',80,'20'),{...tx('Save',200,'21','transfer'),from:'personal',to:'ski'},tx('Bill',420,'22'),
    tx('Travel',40,'24'),tx('Salary',1800,'25','income')]}
it('isolates a negative account and the first bill causing a dip before pay',()=>{
  const {end,payday,accounts:[a,b]}=paydaySummary(sample,today,'',50)
  expect([end,payday]).toEqual(['2027-01-24','2027-01-25'])
  expect(a).toMatchObject({available:0,gap:170,firstBelow:'2027-01-22',date:end,amount:-120})
  expect(a.drivers[0].label).toBe('Bill')
  expect(b.available).toBe(260)
})
it('uses a manual date or an explicit fallback when there is no payroll',()=>{
  const plan={...sample,oneOffs:[]}
  expect(paydayWindow(plan,today).end).toBe('2027-02-16')
  expect(paydaySummary(plan,today,'2027-01-19',0).accounts[0].available).toBe(620)
  expect(paydaySummary(plan,'2027-02-01','',0).accounts[0].stale).toBe(true)
})
it('does not spend an unconfirmed repayment or same-day income before it arrives',()=>{
  const p={...sample,oneOffs:[...sample.oneOffs,tx('Expected repayment',300,'20','income')]}
  expect(paydaySummary(p,today,'',0).accounts[0]).toMatchObject({amount:180,available:0,cautiousGap:120})
  const q={...sample,oneOffs:[tx('Income',800,'18','income')]}
  expect(paydaySummary(q,today,'',0).accounts[0].available).toBe(620)
})
it('handles a future anchor and uses exact cents',()=>{
  const q={...sample,accounts:{personal:2.35,shared:5},oneOffs:[]}
  expect(paydaySummary(q,'2027-01-17','',2.30).accounts[0].available).toBe(0.05)
})
it('continues to withhold an expected credit from before today until it posts',()=>{
  const plan={...sample,oneOffs:[tx('Expected bonus',1350,'19','income')]}
  expect(paydaySummary(plan,'2027-01-20','',0).accounts[0]).toMatchObject({available:620,unconfirmed:1350})
})
it('previews later payday without spending the original earlier credit',()=>{
  const plan={...sample,accounts:{personal:100,shared:310},oneOffs:[tx('Salary',1350,'20','income'),tx('Bill',150,'21')]}
  expect(paydaySummary(plan,today,'2027-01-22',0).accounts[0]).toMatchObject({available:0,amount:-50})
  expect(plan.oneOffs[0].date).toBe('2027-01-20')
})
it('sets the funding deadline to the first uncovered day even when a later low needs more',()=>{
  const plan={...sample,oneOffs:[...sample.oneOffs,tx('Expected bonus',350,'19','income')]}
  const a=paydaySummary(plan,today,'',0).accounts[0]
  expect(a).toMatchObject({cautiousGap:120,firstUncovered:'2027-01-22'})
  expect(a.drivers[0].label).toBe('Bill')
})
