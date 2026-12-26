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

it('keeps recorded credits in the opening balance and separates the pending payment from the first dip',()=>{
  const plan:Plan={...sample,anchor:'2027-01-10',accounts:{personal:10,shared:80},oneOffs:[
    {...tx('Payroll deposit, breakdown unconfirmed',450,'11','income'),source:'manual'},
    {...tx('Credit, purpose unconfirmed',5,'12','income'),source:'manual'},
    {...tx('Loan repayment (paid in full)',35,'13','income'),source:'manual'},
    tx('Rent',520,'19'),tx('Pending payment, not received',75,'20','income'),tx('Bill',125,'24')
  ]}
  const [a,b]=paydaySummary(plan,today,'2027-01-25',0).accounts
  expect(a).toMatchObject({opening:500,firstUncovered:'2027-01-19',firstClose:-20,amount:-70,
    unconfirmed:75,gap:70,cautiousGap:145,drivers:[{label:'Rent'}]})
  expect(b).toMatchObject({available:80,unconfirmed:0,cautiousGap:0})
})
it('keeps pending receipts separate from posted credits and from uncertainty about their purpose',()=>{
  for(const [label,source,withheld] of [
    ['Bonus payment received','manual',0],['Repayment not yet received','manual',40],
    ['Refund pending','manual',40],['Actual credit, category unconfirmed','manual',0],
    ['Expected bonus','bank',0],['Payment not received','manual',40],
    ['Payment unconfirmed','manual',40],['Loan repayment','estimate',40],
    ['Expected to be received','manual',40],['Unconfirmed purpose, not received','manual',40]
  ] as const){
    const t={...tx(label,40,'19','income'),source}
    const p={...sample,oneOffs:[t]}
    expect(paydaySummary(p,today,'',0).accounts[0].unconfirmed,label).toBe(withheld)
    expect(paydaySummary(p,'2027-01-20','',0).accounts[0].unconfirmed,label).toBe(withheld)
  }
})
it('evaluates the low without pending income on its own date and keeps a positive floor separate',()=>{
  const plan:Plan={...sample,oneOffs:[
    tx('Rent',540,'19'),tx('Refund pending',110,'20','income'),tx('Food',35,'21')
  ]}
  const a=paydaySummary(plan,today,'2027-01-25',100).accounts[0]
  expect(a).toMatchObject({date:'2027-01-19',amount:80,gap:20,firstClose:80,
    cautiousDate:'2027-01-21',cautiousLow:45,cautiousGap:55,unconfirmed:110})
  expect(a.pending.map(t=>t.label)).toEqual(['Refund pending'])
})
