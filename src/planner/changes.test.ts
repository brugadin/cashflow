import { describe,it,expect } from 'vitest'
import { candidates,matchesFor,stageChanges,project,type Plan,type Change } from './changes'
import { defaultSettings } from './model'
import { readBackup } from './backup'
import { expandPlanned } from './sim'
const anchor='2027-01-01', end='2027-04-30'
const plan:Plan={ accounts:{personal:600,shared:500,invest:0}, settings:defaultSettings,anchor,
  planned:[{id:'p',label:'Rent',amount:100,account:'personal',type:'expense',active:true,start:anchor,recurrence:{kind:'monthly_fixed',day:31}},
  {id:'g',label:'Save',amount:50,from:'personal',to:'invest',type:'transfer',active:true,start:'2027-01-27',recurrence:{kind:'none'}}],
  oneOffs:[{id:'e',label:'Estimate',amount:52,account:'personal',type:'expense',date:'2027-01-30',source:'estimate'},
    {id:'bank-1',label:'Invoice',amount:49,account:'personal',type:'expense',date:'2027-01-02'},
    {id:'bank-2',label:'Invoice',amount:49,account:'personal',type:'expense',date:'2027-01-02'}],
  budgetActuals:[{id:'b',amount:12,category:'Sports',date:'2027-01-24',account:'shared'}] }
const change=(id:string,date:string,amount:number,more:Partial<Change>={}):Change=>({
  key:candidates(plan,anchor,end).find(r=>r.id===id)!.key,date,amount,scope:'once',...more})
describe('reviewing plan updates',()=>{
 it('changes multiple entries in a draft without mutating the original or posted bank data',()=>{
   const before=JSON.stringify(plan)
   const draft=stageChanges(plan,[change('p','2027-02-02',107),change('g','2027-02-04',50),
     change('e','2027-01-30',52,{match:'bank-1'}),change('b','2027-01-24',14)])
   const r=project(draft,anchor,'2027-02-28')
   expect(r.txs.filter(t=>t.label==='Rent').map(t=>[t.date,t.amount])).toEqual([['2027-02-02',107],['2027-02-28',100]])
   expect(r.txs.filter(t=>t.label==='Invoice')).toHaveLength(2)
   expect(r.days.at(-1)).toMatchObject({personal:245,shared:486,invest:50})
   expect(JSON.stringify(plan)).toEqual(before)
   expect(stageChanges(plan,[])).toBe(plan)
   expect(candidates(draft,anchor,end).some(r=>r.id==='e')).toBe(false)
 })
 it('keeps moved dates through narrow projections and restore',()=>{
   const next=stageChanges(plan,[change('p','2027-02-02',110)])
   const restored=readBackup(JSON.stringify({...next,version:'tacp.v2',goals:[]}))
   const x=expandPlanned(restored.planned[0], new Date('2027-02-02'),new Date('2027-02-02'),defaultSettings)
   expect(x.map(t=>t.amount)).toEqual([110])
   const repeat=stageChanges(next,[change('p','2027-02-03',115)])
   expect(project(repeat,'2027-02-01','2027-02-12').txs.map(t=>t.amount)).toEqual([115])
 })
 it('splits a future series, preserving earlier dates and clamping month ends',()=>{
   const key=candidates(plan,'2027-02-01',end)[0].key
   const future=stageChanges(plan,[{key,scope:'future',date:'2027-02-28',amount:150}])
   expect(project(future,anchor,end).txs.filter(r=>r.label==='Rent').map(t=>[t.date,t.amount]))
    .toEqual([['2027-01-31',100],['2027-02-28',150],['2027-03-31',150],['2027-04-30',150]])
 })
 it('prevents a repeated match, an incompatible account and edits into posted history',()=>{
   const m=change('e','2027-01-30',52,{match:'bank-1'})
   expect(()=>stageChanges(plan,[m,change('p','2027-01-31',100,{match:'bank-1'})])).toThrow()
   expect(()=>stageChanges(plan,[change('b','2027-01-24',12,{match:'bank-1'})])).toThrow()
   expect(()=>stageChanges(plan,[change('p','2027-01-02',11)])).toThrow()
   const next=stageChanges(plan,[m])
   expect(matchesFor(next,candidates(next,anchor,end).find(t=>t.id==='p')!).map(t=>t.id)).toEqual(['bank-2'])
 })
 it('reduces the forecast debit by exactly three euros when the estimate clears',()=>{
   const reduced={...plan,oneOffs:[plan.oneOffs[0]]}
   const actual=stageChanges({...reduced,oneOffs:[...reduced.oneOffs,plan.oneOffs[1]]},[change('e','2027-01-30',52,{match:'bank-1'})])
   expect(project(actual,anchor,end).days.at(-1)!.personal-project(reduced,anchor,end).days.at(-1)!.personal).toBe(3)
 })
})
