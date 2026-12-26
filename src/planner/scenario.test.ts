import {it,expect} from 'vitest'
import {defaultSettings} from './model'
import type {Plan} from './changes'
import {choices,compare} from './scenario'
const start='2027-01-21',end='2027-01-24'
const p:Plan={anchor:start,settings:defaultSettings,accounts:{personal:100,shared:200},budgetActuals:[],
  planned:[{active:true,id:'goal',type:'transfer',from:'personal',to:'ski',label:'Save',amount:120,start,
    recurrence:{kind:'monthly_fixed',day:21}}],
  oneOffs:[{id:'salary',type:'income',label:'Salary',account:'personal',date:'2027-01-25',amount:500},
    {id:'fee',type:'expense',account:'personal',label:'Fee',date:'2027-01-26',amount:90}]}
it('moves both transfer legs across month end and leaves the original and next contribution untouched',()=>{
  const original=JSON.stringify(p)
  const key=choices(p,start,end,'transfer')[0].key
  const result=compare(p,start,end,0,{kind:'transfer',key,date:'2027-02-25'})
  expect(result.accounts[0].before.amount).toBe(-20)
  expect(result.accounts[0].after.amount).toBe(100)
  expect(result.destination).toMatchObject({before:240,after:120,finalBefore:240,finalAfter:240})
  expect(JSON.stringify(p)).toEqual(original)
})
it('includes the payday credit and sees later bills when salary is late',()=>{
  const key=choices(p,start,end,'income')[0].key
  const a=compare(p,start,end,0,{kind:'income',key,date:'2027-01-29'}).accounts[0]
  expect(a.after).toMatchObject({date:'2027-01-26',amount:-110})
  expect(a.before.amount).toBe(-20)
  expect(()=>compare(p,start,end,0,{kind:'income',key,date:'2027-01-25'})).toThrow()
})
it('adds an extra purchase only to the selected account and excludes posted income from choices',()=>{
  const a=compare(p,start,end,50,{kind:'purchase',account:'shared',amount:151.01,date:end}).accounts
  expect(a[1].after.gap).toBe(1.01)
  expect(a[0].after).toEqual(a[0].before)
  expect(choices({...p,oneOffs:[{...p.oneOffs[0],source:'bank'}]},start,end,'income')).toEqual([])
})

import {atRecentPace} from './scenario'
import {project} from './changes'
it('replaces variable allowances once and calculates daily lows separately',()=>{
  const plan:Plan={...p,planned:['personal','shared'].map(account=>({id:account,account,active:true,start,type:'expense',label:'Food',budgetCategory:'Groceries',amount:20+(account==='personal'?31:62),recurrence:{kind:'monthly_fixed',day:22}})),
    oneOffs:['personal','shared'].flatMap((account,j)=>['2026-12-01','2027-01-19'].map((date,i)=>({
      id:account+i,label:'Groceries',budgetCategory:i?'Groceries':'Wants',type:'expense' as const,source:'bank' as const,date,account,amount:31*(j+1)})))}
  const baseline=project(plan,start,end)
  expect(atRecentPace(plan,baseline,'personal',0)).toMatchObject({estimate:4,replaced:20,low:{amount:96}})
  expect(atRecentPace(plan,baseline,'shared',0)).toMatchObject({estimate:8,replaced:20,low:{amount:192}})
  expect(baseline.days[3].personal).toBe(80)
})

import {suggestion} from './scenario'
it('offers only a preview and quantifies the necessary reduction for a positive floor',()=>{
  const plan={...p,accounts:{personal:230,shared:200},planned:[{...p.planned[0],amount:200}]}
  const move=suggestion(plan,start,end,'personal',50)
  expect(move?.reduction).toBe(20)
  expect(move?.after.amount).toBe(230)
  expect(move?.later.amount).toBe(230)
  expect(plan.planned[0].amount).toBe(200)
  expect(suggestion({...plan,planned:[{...plan.planned[0],to:'shared'}]},start,end,'personal',50)).toBeUndefined()
})
