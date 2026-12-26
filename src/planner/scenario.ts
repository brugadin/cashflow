import { candidates, stageChanges, type Plan } from './changes'
import { cashProjection as project, cashKeys, position, shift, type CashKey } from './payday'
import { cents, covered, coverageOf, classify, uniqueEntries, variableScenario, euros, isPosted } from './ledger'
import { isIsoDate, type OneOff } from './model'

export type Scenario =
  | {kind:'purchase';account:CashKey;amount:number;date:string}
  | {kind:'income'|'transfer';key:string;date:string}

export function choices(plan:Plan,start:string,end:string,kind:'income'|'transfer'){
  return candidates(plan,start,shift(end,1)).filter(c=>c.editable && c.tx.type===kind)
}

export function compare(plan:Plan,start:string,end:string,floor:number,scenario:Scenario){
  const {date}=scenario
  if(!isIsoDate(date)||date<start||date>shift(end,90)) throw Error('Choose a date in the preview range.')
  let changed:Plan
  let target:string|undefined
  let checkDate=end
  if(scenario.kind==='purchase'){
    const {amount,account}=scenario
    if(!Number.isSafeInteger(cents(amount))||amount<=0||Math.abs(cents(amount)-100*amount)>1e-6)
      throw Error('Enter a positive purchase amount with up to two decimals.')
    let id='extra-purchase'
    while(plan.oneOffs.some(t=>t.id===id)) id+='-extra'
    const extra={id,label:'Extra purchase',amount,date,account,type:'expense' as const}
    if(covered(extra,coverageOf(plan.oneOffs),plan.anchor)) throw Error('Select a date after the latest bank posting.')
    changed={...plan,oneOffs:[...plan.oneOffs,extra]}
  }else{
    const row=choices(plan,start,end,scenario.kind).find(c=>c.key===scenario.key)
    if(!row||date<=row.tx.date) throw Error('Select a payment and a date later than its scheduled date.')
    changed=stageChanges(plan,[{key:row.key,date,scope:'once',amount:row.tx.amount}])
    target=row.tx.to
    checkDate=shift(date,-1)
  }
  const until=date>shift(end,8)?date:shift(end,8)
  const before=project(plan,start,until),after=project(changed,start,until)
  const accounts=cashKeys.map(account=>({account,before:position(before,account,floor),after:position(after,account,floor)}))
  const at=(p:typeof before,k:string,day:string)=>Number(p.days.find(d=>d.date===day)?.[k]??0)
  const destination=target?{key:target,date:checkDate,before:at(before,target,checkDate),after:at(after,target,checkDate),
    finalBefore:at(before,target,until),finalAfter:at(after,target,until)}:undefined
  return {until,accounts,destination}
}

// Replace only recurring variable allowances. Keep one-off commitments and posted spending.
export function atRecentPace(plan:Plan,baseline:ReturnType<typeof project>,account:CashKey,floor:number) {
  const {days,txs}=baseline
  const start=days[0].date, end=days[days.length-1].date
  const history=uniqueEntries(plan.oneOffs.filter(t=>isPosted(t)&&t.date<start)).map(classify)
  const coverage=coverageOf(history)[account]
  if(!coverage||coverage.last<shift(start,-31)) return
  const rate=variableScenario(history.filter(t=>t.account===account),{[account]:coverage},plan.anchor,start,end)
  if(!rate) return
  const ids=new Set(plan.planned.filter(p=>p.recurrence.kind!=='none'&&p.type==='expense'&&
    /^(groceries|wants)\b/i.test(p.budgetCategory||'')).map(p=>p.id))
  const removed=txs.filter(t=>t.account===account&&t.source==='estimate'&&ids.has(t.id.slice(0,-11)))
  const keep=txs.filter(t=>!removed.includes(t))
  let replaced=0,used=0
  const revised=days.map((d,i)=>{
    replaced+=removed.filter(t=>t.date===d.date).reduce((s,t)=>s+cents(t.amount),0)
    const total=Math.round((i+1)*rate.sum/rate.days)
    const extra:OneOff={id:'pace-'+d.date,label:'Recent spending pace',type:'expense',account,date:d.date,amount:euros(total-used)}
    keep.push(extra)
    used=total
    return {...d,[account]:euros(cents(d[account]||0)+replaced-used)}
  })
  return {months:rate.months,estimate:euros(used),replaced:euros(replaced),
    low:position({...baseline,days:revised,txs:keep},account,floor)}
}

// A suggestion is an alternative plan, never an instruction to reduce a standing order.
// Restrict it to a savings destination. Moving money between cash accounts may move the shortfall.
export function suggestion(plan:Plan,start:string,end:string,account:CashKey,floor:number) {
  const base=position(project(plan,start,end),account,floor)
  if(!base.cautiousGap || base.openingGap) return
  const options=choices(plan,start,end,'transfer').filter(r=>r.tx.from===account&&r.tx.to&&
    !cashKeys.some(k=>k===r.tx.to)&&r.tx.date<=(base.firstUncovered??base.date))
    .sort((a,b)=>b.tx.amount-a.tx.amount)
  for(const row of options){
    const date=shift(end,2)
    const next=stageChanges(plan,[{key:row.key,date,scope:'once',amount:row.tx.amount}])
    const after=position(project(next,start,end),account,floor)
    if(after.cautiousGap>=base.cautiousGap) continue
    const reduction=cents(base.cautiousGap)<cents(row.tx.amount)?base.cautiousGap:undefined
    const later=position(project(next,start,shift(end,8)),account,floor)
    return {tx:row.tx,key:row.key,date,after,reduction,later}
  }
}
