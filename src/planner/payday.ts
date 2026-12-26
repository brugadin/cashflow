import { addDays, iso, isIsoDate, type OneOff } from './model'
import { cents, euros, isPosted, signed, coverageOf } from './ledger'
import { project, candidates, stageChanges, type Plan } from './changes'

export const cashKeys = ['personal','shared'] as const
export type CashKey = typeof cashKeys[number]
export type Projection = ReturnType<typeof project> & {carried?:OneOff[]}
export const shift = (date:string,days:number) => iso(addDays(new Date(date),days))
export const niceDate = (date:string) => new Date(date).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})
// A recorded credit may have an unknown purpose or payroll breakdown. That
// affects categorisation only. Never change bank coverage to classify a receipt.
export function uncertain(t:OneOff):boolean {
  if(t.type!=='income'||isPosted(t)) return false
  // A provisional payday changes timing, not the existence of each
  // scheduled salary. Keep any independent pending or unpaid marker.
  const scheduledPay = t.source==='estimate' && /\b(salary|payroll|paycheck|paycheque|salaris|wages)\b/i.test(t.label)
  const description = scheduledPay ? t.label.replace(
    /\b(?:pay(?:ment)?[ -]?date (?:is )?(?:provisional|tentative)|(?:provisional|tentative) pay(?:ment)?[ -]?date)\b/gi,' ') : t.label
  const label=description.replace(
    /\b(?:(?:breakdown|purpose|category|allocation|split)\s+(?:is\s+)?(?:unconfirmed|pending|unknown)|(?:unconfirmed|pending|unknown)\s+(?:breakdown|purpose|category|allocation|split))\b/gi,' ')
  // Negation and explicit pending status take precedence over "received" or "paid".
  if(/\b(not (?:yet )?(?:received|paid|credited|settled|confirmed)|unpaid|outstanding|awaiting|pending|unconfirmed|expected|provisional|possible|potential|tentative)\b/i.test(label)) return true
  const recorded=t.source==='manual'||t.source===undefined
  if(recorded && /\b(received|paid in full|credited|settled|actual (?:combined )?deposit)\b/i.test(label)) return false
  // A noun describes the type of credit, not whether a manual receipt cleared.
  return t.source!=='manual' && /\b(repayment|refund|bonus|terugbetaling)\b/i.test(label)
}

export function cashProjection(plan:Plan,start:string,end:string):Projection {
  const view=project(plan,start,end)
  if(start<=plan.anchor) return view
  const prior=project(plan,plan.anchor,shift(start,-1)).txs.filter(uncertain)
  return {...view,carried:prior}
}

export function localDay(){
  const d=new Date()
  return iso(new Date(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())))
}

export function paydayWindow(plan:Plan,today:string,custom='') {
  const start = today < plan.anchor ? plan.anchor : today
  const pays = project(plan,start,shift(start,93)).txs.filter(t =>
    t.type==='income' && t.account==='personal' && t.date>start && !isPosted(t) &&
    /\b(salary|payroll|paycheck|paycheque|salaris|loon|wages|sueldo|nómina)\b/i.test(t.label) &&
    !/gross|bruto|bonus|refund/i.test(t.label))
  const chosen = isIsoDate(custom) && custom>start && custom<=shift(start,366) ? custom : undefined
  const payday=chosen || pays[0]?.date
  const end=shift(payday || shift(start,30),-1)
  return {start,end,payday,source:chosen?'Selected date':payday?'From '+pays[0].label:'No scheduled salary found',suggested:pays[0]?.date}
}

// Use integer cents and the lowest point on the account paying the bill.
// An incoming payment later today does not increase the opening cash available now.
export function position(forecast:Projection,account:CashKey,floor:number) {
  const {days,txs}=forecast
  if(!days.length) throw Error('There are no balances for these dates.')
  const first=days[0]
  const opening=cents(first[account]??0)-txs.filter(t=>t.date===first.date).reduce((s,t)=>s+signed(t,account),0)
  const low=days.reduce((a,b)=>(b[account]??0)<(a[account]??0)?b:a)
  const amount=cents(low[account]??0)
  const target=Math.max(0,cents(floor))
  const dip=days.find(d=>cents(d[account]??0)<target)
  const negative=days.find(d=>cents(d[account]??0)<0)
  const unconfirmed=txs.filter(t=>t.account===account&&uncertain(t))
  const prior=(forecast.carried??[]).filter(t=>t.account===account)
  const pending=[...prior,...unconfirmed]
  let withheld=prior.reduce((sum,t)=>sum+signed(t,account),0)
  const cautiousOpening=opening-withheld
  let cautiousLow=Infinity
  let cautiousDate=first.date
  const openingGap=cautiousOpening<target
  let firstUncovered=openingGap?first.date:undefined
  let safe=cautiousOpening
  for(const d of days){
    withheld+=unconfirmed.filter(t=>t.date===d.date).reduce((s,t)=>s+signed(t,account),0)
    const close=cents(d[account]??0)-withheld
    if(close<cautiousLow){cautiousLow=close;cautiousDate=d.date}
    safe=Math.min(safe,close)
    if(!firstUncovered && safe<target) firstUncovered=d.date
  }
  const causeDate=dip?.date || firstUncovered || low.date
  const debits=txs.filter(t=>t.date<=causeDate&&signed(t,account)<0)
  const drivers=debits.filter(t=>t.date===causeDate).sort((a,b)=>signed(a,account)-signed(b,account))
  const risk=drivers.length?drivers:debits.sort((a,b)=>signed(a,account)-signed(b,account))
  return { account,openingGap,firstUncovered,opening:euros(opening),amount:euros(amount),date:low.date,floor:euros(target),
    pending,cautiousLow:euros(cautiousLow),cautiousDate,cautiousOpening:euros(cautiousOpening),
    firstBelow:dip?.date,firstClose:dip?euros(cents(dip[account]??0)):undefined,firstNegative:negative?.date, gap:euros(Math.max(0,target-amount)),
    available:euros(Math.max(0,safe-target)),cautiousGap:euros(Math.max(0,target-safe)),
    unconfirmed:euros(withheld),drivers:risk.slice(0,3) }
}
export function paydaySummary(plan:Plan,today:string,custom:string,floor:number) {
  const window=paydayWindow(plan,today,custom)
  let viewPlan=plan
  if(custom && window.payday===custom && window.suggested && window.suggested<custom){
    const row=candidates(plan,window.suggested,window.suggested).find(r=>r.editable&&r.tx.type==='income'&&r.tx.account==='personal'&&
      /\b(salary|payroll|paycheck|paycheque|salaris|loon|wages|sueldo|nómina)\b/i.test(r.tx.label)&&!/gross|bruto|bonus|refund/i.test(r.tx.label))
    if(row) viewPlan=stageChanges(plan,[{key:row.key,date:custom,scope:'once',amount:row.tx.amount}])
  }
  const projection=cashProjection(viewPlan,window.start,window.end)
  const range=coverageOf(plan.oneOffs)
  const accounts=cashKeys.map(key=>{
    const last=range[key]?.last
    const through=last && last>=plan.anchor && last<=today ? last : plan.anchor
    return {...position(projection,key,floor),through,last,stale:through<shift(today,-7)}
  })
  return {...window,accounts,projection,viewPlan}
}
