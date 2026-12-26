import {it,expect} from 'vitest'
import {freeze,confirmWeek,postedCloses,readWeeks,measure,type Week} from './accuracy'
import type {Plan} from './changes'
import {defaultSettings} from './model'
const day='2027-01-31'
const plan:Plan={anchor:day,accounts:{personal:100,shared:50},planned:[],budgetActuals:[],settings:defaultSettings,
  oneOffs:[{type:'expense',account:'personal',label:'Bill',id:'bill',date:'2027-02-02',amount:120}]}
const series=(n:number)=>Array(7).fill(n)
it('freezes tomorrow through day seven, blocking overlap and hindsight',()=>{
  const weeks=freeze([],plan,day)
  const revised={...plan,oneOffs:[]}
  expect(freeze([],revised,day)[0].forecast.personal[1]).toBe(100)
  expect(weeks[0].forecast.personal).toEqual([100,-20,-20,-20,-20,-20,-20])
  expect(()=>freeze(weeks,plan,'2027-02-06')).toThrow()
  expect(freeze(weeks,plan,'2027-02-07')).toHaveLength(2)
  expect(()=>freeze([],{...plan,oneOffs:[{...plan.oneOffs[0],source:'bank'}]},day)).toThrow()
})
it('uses only posted entries on both legs with user-confirmed coverage',()=>{
  const [w]=freeze([],plan,day)
  const posted:Plan={...plan,oneOffs:[...plan.oneOffs,{id:'bank-1',type:'transfer',from:'personal',to:'shared',date:'2027-02-02',label:'Posted',amount:15.01}]}
  expect(postedCloses(posted,w,'personal',100)[1]).toBe(84.99)
  expect(postedCloses(posted,w,'shared',50)[6]).toBe(65.01)
  expect(()=>confirmWeek([w],w.start,'personal',series(10),'2027-02-07',false)).toThrow()
  const confirmed=confirmWeek([w],w.start,'personal',series(10),'2027-02-08',true)
  expect(()=>confirmWeek(confirmed,w.start,'personal',series(15),'2027-02-08',true)).toThrow()
  expect(measure(confirmed,'shared')).toMatchObject({complete:0,incomplete:1,medianError:undefined})
  expect(measure(confirmed,'personal')).toMatchObject({complete:1,changed:1,falseAlarms:1})
})
it('counts misses and false alarms separately and excludes incomplete observations',()=>{
  const weeks:Week[]=[[10,-10],[-5,1],[-5,-2],[0,0],[1,1]].map(([p,a],i)=>({start:'2027-02-0'+(i+1),
    forecast:{personal:series(p),shared:series(0)},actual:{personal:i===4?[1]:series(a)}}))
  expect(measure(weeks,'personal')).toEqual({actual:2,predicted:2,missed:1,falseAlarms:1,complete:4,incomplete:1,changed:0,medianError:4.5,bias:2.75})
  expect(readWeeks([null,{},weeks[0],weeks[0]])).toHaveLength(1)
})
