import {it,expect} from 'vitest'
import {defaultSettings,type Planned} from './model'
import {simulate} from './sim'
import {rangeFlow} from './ledger'
const date='2027-01-21'
const p:Planned = {id:'invest',type:'transfer',active:true,from:'personal',to:'invest',amount:80,start:date,label:'Save',recurrence:{kind:'none'}}
const e:Planned = {id:'bill',type:'expense',account:'personal',amount:60,active:true,start:date,label:'Bill',recurrence:{kind:'none'}}
const run=(plans:Planned[])=>simulate({personal:100,shared:200,invest:0},plans,[],new Date(date),new Date(date),{...defaultSettings,guardrailFloor:0})
it('honours full instructions regardless of the order on a day',()=>{
  for(const plans of [[p,e],[e,p]]){
    const r=run(plans)
    expect(r.days[0]).toMatchObject({personal:-40,invest:80})
    expect(r.etfInflowsByDate[date]).toBe(80)
    expect(rangeFlow(r.txs,r.days[0] as any,['personal','invest']).out).toBe(60)
  }
})
it('accounts for spending once across overlapping allowances on the same account',()=>{
  const grocery={...e,budgetCategory:'Food',recurrence:{kind:'monthly_fixed' as const,day:21},amount:100}
  const {days,txs}=simulate({personal:500,shared:250},[grocery,{...grocery,id:'other'},{...grocery,id:'house',account:'shared'}],
    [], new Date(date), new Date(date),defaultSettings,[{id:'m',date,category:'Food',amount:130,account:'personal'}])
  expect(days[0]).toMatchObject({personal:300,shared:150})
  expect(txs.filter(t=>t.source==='estimate'&&t.account==='personal').map(t=>t.amount)).toEqual([70])
})

const food = (day: number): Planned => ({
  ...e, id: 'food-' + day, start: '2027-01-01', budgetCategory: 'Food',
  amount: 100, recurrence: {kind:'monthly_fixed', day}
})

it.each([80, 130, 0])('keeps the forecast fixed when the view includes a prior allowance and €%i of spending', amount => {
  const anchor = '2027-01-15'
  const actuals = amount ? [{id:'m', date:'2027-01-05', category:'Food', amount, account:'personal'}] : []
  const view = (from: string) => simulate({personal:100}, [food(21), food(7)], [],
    new Date(from), new Date('2027-01-31'), defaultSettings, actuals, new Date(anchor))
  const wide = view('2027-01-01'), narrow = view(anchor)
  expect(narrow.days).toEqual(wide.days.filter(d => d.date >= anchor))
  expect(narrow.txs).toEqual(wide.txs.filter(t => t.date >= anchor))
  expect(narrow.days[0].personal).toBe(100)
  expect(narrow.txs.map(t => [t.date,t.amount])).toEqual([['2027-01-21',100 - Math.max(0, amount - 100)]])
})

it('allocates across month boundaries without replaying an earlier unspent allowance', () => {
  const anchor = '2027-02-02'
  const weekly: Planned = {...food(4), id:'weekly', start:'2027-02-01', recurrence:{kind:'weekly',dayOfWeek:4}}
  const actuals = [{id:'m', date:'2027-01-31', category:'Food', amount:70, account:'personal'}]
  const view = (from: string) => simulate({personal:150}, [food(7), food(21), weekly], [],
    new Date(from), new Date('2027-02-05'), defaultSettings, actuals, new Date(anchor))
  const wide = view('2027-01-01'), narrow = view(anchor)
  expect(narrow.days).toEqual(wide.days.filter(d => d.date >= anchor))
  expect(narrow.txs.map(t => [t.date,t.amount])).toEqual([['2027-02-04',100]])
  expect(narrow.days[0].personal).toBe(150)
  expect(narrow.days.at(-1)?.personal).toBe(50)
})
