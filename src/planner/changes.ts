import { addDays, iso, isIsoDate, type AccountsMap, type OneOff, type Planned, type SettingsState } from './model'
import { accountsOf, cents, covered, coverageOf, isPosted, uniqueEntries, type Actual } from './ledger'
import { expandPlanned, simulate } from './sim'

export type Plan = {
  accounts: AccountsMap; planned: Planned[]; oneOffs: OneOff[]
  budgetActuals: Actual[]; settings: SettingsState; anchor: string
}
export type Change = { key: string; date: string; amount: number; scope: 'once' | 'future'; match?: string }
export type Candidate = {
  key: string; tx: OneOff; recurring: boolean; editable: boolean; matchable: boolean; futureAllowed: boolean
  source: 'plan' | 'one' | 'budget'; id: string; original: string
}
export function project(p: Plan, from: string, to: string) {
  return simulate(p.accounts, p.planned, p.oneOffs, new Date(from), new Date(to), p.settings, p.budgetActuals, new Date(p.anchor))
}
function linked(p: Plan) {
  return new Set([...p.oneOffs, ...p.budgetActuals, ...p.planned.flatMap(t => t.overrides || [])]
    .map(t => t.matchedBankId).filter(Boolean))
}
const sameAccounts = (a: OneOff,b: OneOff) => a.type === b.type && JSON.stringify(accountsOf(a)) === JSON.stringify(accountsOf(b))
export function matchesFor(plan: Plan, row: Candidate) {
  if (!row.matchable) return []
  const taken = linked(plan)
  return uniqueEntries(plan.oneOffs.filter(isPosted)).filter(t => !taken.has(t.id) &&
    sameAccounts(row.tx, t) && Math.abs(Date.parse(t.date) - Date.parse(row.tx.date)) <= 31 * 86400000)
    .sort((a,b) => Math.abs(a.amount-row.tx.amount) - Math.abs(b.amount-row.tx.amount))
}
export function candidates(plan: Plan, from: string, to: string): Candidate[] {
  if (!isIsoDate(from) || !isIsoDate(to) || to < from || Date.parse(to)-Date.parse(from)>1461*86400000) return []
  const rows: Candidate[] = []
  const coverage = coverageOf(plan.oneOffs)
  function add(tx: OneOff, source: Candidate['source'], id: string, rule?: Planned) {
    if (tx.date<from || tx.date>to || tx.matchedBankId || (source==='one' && isPosted(tx))) return
    const recurring = !!rule && rule.recurrence.kind !== 'none'
    const original = rule ? tx.id.slice(-10) : tx.date
    const editable = tx.date >= plan.anchor && !covered(tx,coverage,plan.anchor)
    const matchable = !(recurring && rule?.budgetCategory && tx.type==='expense')
    if (!editable && !matchable) return
    rows.push({ key:JSON.stringify([source,id,original]),tx,source,id,original,recurring,editable,matchable,
      futureAllowed: recurring && editable && !id.startsWith('goal-auto-') &&
        !rule?.overrides?.some(o => o.original >= original) })
  }
  for (const rule of plan.planned) {
    for (const tx of expandPlanned(rule,new Date(from),new Date(to),plan.settings)) add(tx,'plan',rule.id,rule)
  }
  for (const t of plan.oneOffs) add(t,'one',t.id)
  for (const a of plan.budgetActuals) {
    const account = a.account || plan.planned.find(p => p.budgetCategory === a.category && p.account)?.account || 'personal'
    add({ ...a, label:a.label || a.category, account, type:'expense',source:'manual', budgetCategory:a.category },'budget',a.id)
  }
  return rows.sort((a,b)=>a.tx.date.localeCompare(b.tx.date))
}

export function stageChanges(plan: Plan, changes: Change[]): Plan {
  if (!changes.length) return plan
  const days = changes.map(c=>JSON.parse(c.key)[2] as string).sort()
  const dates = plan.planned.flatMap(p=>p.overrides || []).filter(o=>days.includes(o.original)).map(o=>o.date)
  const range = [...days,...dates].sort()
  const rows = new Map(candidates(plan,range[0],range[range.length-1]).map(r=>[r.key,r]))
  const seen = new Set<string>(), taken = linked(plan)
  const result = {...plan,planned:[...plan.planned],oneOffs:[...plan.oneOffs],budgetActuals:[...plan.budgetActuals]}
  for (const change of changes) {
    const {key, amount, date, scope, match} = change
    const row = rows.get(key)
    if (!row || seen.has(key)) throw Error('This occurrence has changed. Select it again.')
    seen.add(key)
    if (!isIsoDate(date) || !Number.isSafeInteger(cents(amount)) || cents(amount)<1 || Math.abs(cents(amount)-100*amount)>1e-6)
      throw Error('Enter a valid date and a positive amount with up to two decimals.')
    if (match) {
      if (scope!=='once' || taken.has(match) || !matchesFor(plan,row).some(t=>t.id===match))
        throw Error('Choose a different compatible posting for each entry.')
      taken.add(match)
    } else if (!row.editable || date<plan.anchor || covered({...row.tx,date},coverageOf(plan.oneOffs),plan.anchor)) {
      throw Error('Use an unposted date on or after the balance date. Recorded history is read-only.')
    }
    const fields = match ? {matchedBankId:match} : {date,amount}
    if (row.source==='one') result.oneOffs = result.oneOffs.map(t=>t.id===row.id?{...t,...fields}:t)
    if (row.source==='budget') result.budgetActuals = result.budgetActuals.map(t=>t.id===row.id?{...t,...fields}:t)
    if (row.source!=='plan') continue
    const i = result.planned.findIndex(p=>p.id===row.id)
    const p = result.planned[i]
    if (scope==='future') {
      if (!row.futureAllowed || changes.some(c=>c.key!==key && rows.get(c.key)?.id===row.id))
        throw Error('Review future changes separately from exceptions on this schedule.')
      const rec = {...p.recurrence}
      if (date!==row.original) {
        if (rec.kind==='weekly') rec.dayOfWeek=new Date(date).getUTCDay()
        else if(rec.kind==='monthly_fixed') rec.day=new Date(date).getUTCDate()
        else throw Error('For month-end schedules, move only this occurrence or keep its date.')
      }
      if (rec.until && date>rec.until) throw Error('The new start is after the schedule ends.')
      if (date < row.original && expandPlanned(p,new Date(date),addDays(new Date(row.original),-1),plan.settings).length)
        throw Error('The new date overlaps a previous occurrence.')
      const id=p.id+'-from-'+row.original
      if(result.planned.some(r=>r.id===id)) throw Error('This schedule has already been split.')
      const after={...p,id,start:date,amount,recurrence:rec,overrides:undefined}
      if(p.start===row.original) result.planned[i]={...after,id:p.id}
      else {
        result.planned[i]={...p,recurrence:{...p.recurrence,until:iso(addDays(new Date(row.original),-1))}}
        result.planned.push(after)
      }
    } else if(!row.recurring && !match) {
      result.planned[i]={...p,amount,start:date,overrides:undefined}
    } else {
      const remaining=(p.overrides||[]).filter(o=>o.original!==row.original)
      result.planned[i]={...p,overrides:[...remaining,{original:row.original,date:match?row.tx.date:date,
        amount:match?row.tx.amount:amount,matchedBankId:match}]}
    }
  }
  return result
}
