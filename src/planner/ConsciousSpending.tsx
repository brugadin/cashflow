import React, { useMemo, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { euros, status } from './ledger'
import { fmtEUR, type OneOff } from './model'
import { niceDate } from './payday'
import { purposes, spendingReport, type SpendingGroup, type SpendingItem } from './spending'

type Props = {
  entries: OneOff[]
  start: string
  end: string
  goalAccounts: string[]
  overrides?: Record<string,string>
  disabled: boolean
  onSave: (overrides: Record<string,string>) => Promise<void>
  onPlan: () => void
}

const money = (c: number) => fmtEUR(euros(c))
const colors:Record<string,string> = {
  'Living costs':'#0f766e', 'Debt payments':'#be5a35', Wants:'#b77901',
  Savings:'#15803d', Investments:'#2563eb', 'Needs review':'#64748b',
}
const palette = ['#155e75','#047857','#b45309','#4338ca','#be4a54','#475569','#0369a1','#7e22ce']
const percent = (part:number,total:number) => part*100/total < 0.05 ? '<0.1%' : (part*100/total).toFixed(1)+'%'

function Item({item,editable,onSave,locked,clear}:{clear:()=>void;item:SpendingItem;editable:boolean;locked:boolean;onSave:(key:string,choice:string)=>Promise<boolean>}) {
  const {tx,category,key,corrected} = item
  const [choice, setChoice] = useState<string>()
  const initial = corrected ? category : ''
  return <li className="min-w-0 space-y-1 py-2">
    <div className="flex items-start justify-between gap-2">
      <span className="min-w-0 font-medium">{tx.label}</span>
      <span className="shrink-0 tabular-nums">{money(item.amount)}</span>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-1 text-slate-600">
      <span>{niceDate(tx.date)} · {status(tx)} · {tx.account || tx.from}{tx.to && ' → '+tx.to.replace(/_/g,' ')}</span>
      {editable && choice===undefined && <button type="button" className="py-1 font-medium text-teal-800 underline"
        aria-label={'Change category for '+tx.label+' on '+tx.date} onClick={()=>{clear();setChoice(initial)}}>
        {category==='Needs review' ? 'Assign category' : category+' · Change'}</button>}
    </div>
    {editable && choice!==undefined && <div className="grid min-w-0 gap-1">
      <label>Category for this payment
        <select className="mt-1 block w-full min-w-0 rounded border bg-white p-2" value={choice}
          onChange={e=>setChoice(e.target.value)}>
          <option value="">Automatic</option>
          {purposes.map(p=><option key={p}>{p}</option>)}
        </select>
      </label>
      <p className="text-slate-600">Applies only to this entry in Conscious Spending. Budgets and balances stay the same.</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={locked||choice===initial} onClick={async()=>{if(await onSave(key,choice)) setChoice(undefined)}}>Save category</Button>
        <Button size="sm" variant="outline" onClick={()=>{clear();setChoice(undefined)}}>Cancel</Button>
      </div>
    </div>}
  </li>
}

export function ConsciousSpending({entries,start,end,goalAccounts,overrides,disabled,onSave,onPlan}:Props) {
  const [byPurpose,setByPurpose]=useState(false)
  const [busy,setBusy]=useState(false)
  const [notice,setNotice]=useState('')
  const [error,setError]=useState('')
  const [open,setOpen]=useState('')
  const report=useMemo(()=>spendingReport(entries,start,end,goalAccounts,overrides),[entries,start,end,goalAccounts,overrides])
  const {total,recorded,planned,groups,classes,separate}=report
  const rows=byPurpose ? groups : classes
  const funded=new Set(groups.flatMap(g=>g.items.flatMap(({tx})=>tx.type==='transfer'&&tx.to?[tx.to]:[])))
  const drawsOnFund=groups.some(g=>g.items.some(({tx})=>tx.type==='expense'&&tx.account&&funded.has(tx.account)))
  const extra=separate.reduce((sum,r)=>sum+r.amount,0)
  function clear(){setError('');setNotice('')}
  async function save(key:string,choice:string){
    setError(''); setNotice(''); setBusy(true)
    const next={...overrides}
    if (choice) next[key]=choice
    else delete next[key]
    try {
      await onSave(next)
      setNotice(choice ? 'Saved as '+choice+'.' : 'Automatic category restored.')
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Category could not be verified.')
      return false
    } finally {setBusy(false)}
  }
  const color=(row:SpendingGroup,i:number)=>Object.prototype.hasOwnProperty.call(colors,row.label)?colors[row.label]:palette[i%palette.length]
  function rowView(row:SpendingGroup,i:number,outside=false) {
    const id=(outside?'extra':byPurpose?'category':'class')+':'+row.label
    const review=row.label==='Needs review'
    const sample=Array.from(new Set(row.items.map(item=>item.category))).slice(0,3)
    const expanded=open===id
    const booked=row.items.filter(({tx})=>['Manual','Posted'].includes(status(tx)))
      .reduce((sum,item)=>sum+item.amount,0)
    const sub=review ? row.items.length+' to check' :
      outside ? 'Outside spending' : byPurpose ? '' : sample.filter(c=>c!==row.label).join(' · ')
    return <div key={id} className="min-w-0 border-b border-slate-100 last:border-0">
      <button type="button" className="grid min-h-10 w-full min-w-0 grid-cols-[auto_1fr_auto_auto] items-center gap-x-2 py-1.5 text-left hover:bg-slate-50"
        aria-expanded={expanded} onClick={()=>{clear();setOpen(expanded?'':id)}}>
        <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{background:outside?'#cbd5e1':color(row,i)}}/>
        <span className="min-w-0 text-sm font-medium">{row.label}
          {sub&&<span className="block text-xs font-normal text-slate-600">{sub}</span>}
        </span>
        <span className="text-right tabular-nums"><b className="block text-sm font-semibold">{money(row.amount)}</b>
          {!outside&&<span className="text-xs text-slate-600">{percent(row.amount,total)}</span>}</span>
        <ChevronDown aria-hidden size={15} className={expanded?'rotate-180':''}/>
      </button>
      {expanded && <div className="rounded-lg bg-slate-50 px-2 py-1 text-xs">
        <p className="flex flex-wrap justify-between gap-1 py-2 font-semibold">
          <span>Recorded {money(booked)}</span><span>Planned {money(row.amount-booked)}</span>
        </p>
        {row.label==='Wants'&&<p className="pb-1">Includes optional purchases and plans. Some may already be paid or committed.</p>}
        {outside&&<p className="py-1">This moves cash. Counting it as a purchase could duplicate spending.</p>}
        <ul aria-label={row.label+' entries'} className="max-h-80 divide-y overflow-auto">
          {row.items.map(item=><Item key={item.key} item={item} clear={clear} editable={!outside&&item.tx.type==='expense'} locked={disabled||busy} onSave={save}/>)}
        </ul>
      </div>}
    </div>
  }
  return <section aria-label="Conscious Spending" className="min-w-0 space-y-2 text-sm [overflow-wrap:anywhere]">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-xl font-semibold">Conscious Spending</h2>
      <div role="group" aria-label="Group spending" className="inline-flex rounded-lg bg-slate-100 p-0.5">
        {['Priorities','Categories'].map((name,i)=><button type="button" key={name}
          aria-pressed={byPurpose===!!i} onClick={()=>{clear();setByPurpose(!!i);setOpen('')}}
          className={'rounded-md px-2.5 py-1.5 text-xs font-medium '+(byPurpose===!!i?'bg-white text-teal-900 shadow-sm':'text-slate-600')}>{name}</button>)}
      </div>
    </div>
    {total>0 ? <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <strong className="text-xl tabular-nums">{money(total)}</strong>
        <span className="text-xs text-slate-600">Spending &amp; allocations</span>
      </div>
      <div aria-hidden className="flex h-3 overflow-hidden rounded">
        {rows.map((r,i)=><span key={r.label} style={{width:100*r.amount/total+'%',background:color(r,i)}}/>)}
      </div>
      <div className="flex flex-wrap justify-between gap-x-2 text-xs tabular-nums text-slate-600">
        <span>Recorded {money(recorded)}</span><span>Planned {money(planned)}</span>
      </div>
      <div>{rows.map((r,i)=>rowView(r,i))}</div>
      {drawsOnFund&&<p className="text-xs text-slate-600">Gross activity includes both transfers into a fund and purchases from that fund. See Flow for the net cash change.</p>}
    </> : <p className="text-slate-600">No spending or allocations in this range.</p>}
    {error&&<p role="alert" className="text-red-800">{error}</p>}
    {notice&&<p role="status" className="text-teal-800">{notice}</p>}
    {extra>0&&<div className="rounded-lg bg-slate-50 px-2">
      {separate.map((r,i)=>rowView(r,i,true))}
      <p className="flex flex-wrap justify-between gap-1 border-t py-2 text-xs font-medium">
        <span>Total including {separate.length===1?separate[0].label.toLowerCase():'these movements'}</span><span>{money(total+extra)}</span></p>
    </div>}
    <button type="button" onClick={onPlan} className="py-1 text-left text-sm font-semibold text-teal-800 underline">Adjust wants, savings &amp; investments</button>
  </section>
}
