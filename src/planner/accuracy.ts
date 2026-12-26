import { project, type Plan } from './changes'
import { shift, type CashKey, cashKeys } from './payday'
import { cents, euros, isPosted, signed, uniqueEntries } from './ledger'
import { isIsoDate } from './model'

export type Week={
  start:string
  forecast:Record<CashKey,number[]>
  actual?:Partial<Record<CashKey,number[]>>
  changed?:boolean
}
const complete=(values:unknown):values is number[]=>Array.isArray(values)&&values.length===7&&
  values.every(n=>Number.isFinite(n)&&Number.isSafeInteger(cents(n)))
export function readWeeks(value:unknown):Week[]{
  if(!Array.isArray(value))return []
  const weeks:Week[]=[]
  for(const w of value) {
    if(!w||!isIsoDate(w.start)||!cashKeys.every(k=>complete(w.forecast?.[k])) ||
      (weeks.length&&w.start<=shift(weeks[weeks.length-1].start,6))) continue
    const actual:Week['actual']={}
    for(const k of cashKeys) if(complete(w.actual?.[k]))actual[k]=w.actual[k]
    weeks.push({start:w.start,forecast:w.forecast,actual,changed:w.changed===true})
  }
  return weeks
}

// Only the next seven complete calendar days. Never reconstruct a forecast after the fact.
export function freeze(weeks:Week[],plan:Plan,today:string):Week[] {
  const start=shift(today,1)
  if(plan.anchor>start||weeks.some(w=>shift(w.start,6)>=start)||plan.oneOffs.some(t=>isPosted(t)&&t.date>=start))
    throw Error('Wait until the current week ends and check the opening date and future postings.')
  const days=project(plan,start,shift(start,6)).days
  const series=(key:CashKey)=>days.map(d=>d[key])
  const forecast={personal:series('personal'),shared:series('shared')}
  if(!cashKeys.every(k=>complete(forecast[k]))) throw Error('Both opening balances are required.')
  return [...weeks,{start,forecast}]
}

// Start with a confirmed opening balance. Planned items, expected payments and estimates
// never count as observations. The owner must confirm coverage including days with no activity.
export function postedCloses(plan:Plan,week:Week,account:CashKey,opening:number){
  if(!Number.isSafeInteger(cents(opening))) throw Error('Check the opening balance.')
  let balance=cents(opening)
  const postings=uniqueEntries(plan.oneOffs.filter(isPosted))
  return Array.from({length:7},(_,i)=>{
    const date=shift(week.start,i)
    for(const t of postings) if(t.date===date) balance+=signed(t,account)
    return euros(balance)
  })
}

export function confirmWeek(weeks:Week[],start:string,account:CashKey,values:number[],today:string,changed:boolean) {
  const week=weeks.find(w=>w.start===start)
  if(!week||shift(start,6)>=today||week.actual?.[account]||!complete(values))
    throw Error('Only complete, finished weeks can be confirmed once per account.')
  return weeks.map(w=>w!==week?w:{...w,changed:w.changed||changed,actual:{...w.actual,[account]:values.slice()}})
}

export function measure(weeks:Week[],account:CashKey){
  let actual=0,predicted=0,missed=0,falseAlarms=0,changed=0,total=0
  const errors:number[]=[]
  for(const w of weeks){
    const p=w.forecast[account],a=w.actual?.[account]
    if(!complete(p)||!complete(a))continue
    const low=cents(Math.min(...p)),observed=cents(Math.min(...a))
    if(w.changed)changed++
    if(low<0)predicted++
    if(observed<0)actual++
    if(low>=0&&observed<0)missed++
    if(low<0&&observed>=0)falseAlarms++
    errors.push(Math.abs(low-observed))
    total+=low-observed
  }
  errors.sort((a,b)=>a-b)
  const n=errors.length
  return {complete:n,incomplete:weeks.length-n,changed,actual,predicted,missed,falseAlarms,
    medianError:n?euros((errors[Math.floor((n-1)/2)]+errors[Math.floor(n/2)])/2):undefined,
    bias:n?euros(total/n):undefined}
}
