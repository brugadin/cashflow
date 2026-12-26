import React, { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { sameJSON } from '@/lib/equality'
import type { Plan } from './changes'
import { cents, euros } from './ledger'
import { addMonths, fmtEUR, isCoreRequiredAccount, isIsoDate, iso, recurrenceSummary } from './model'
import { cashKeys, niceDate, shift, type CashKey } from './payday'
import { rebalance, type Proposal } from './rebalance'
import { expandPlanned } from './sim'
import { optionalRule } from './spending'

type Props = {
  plan: Plan
  today: string
  disabled: boolean
  onSave: (plan: Plan) => Promise<void>
  onAccounts: () => void
}
type Preview = { before:Plan; proposal:Proposal; result:ReturnType<typeof rebalance> }
const field='mt-1 block w-full min-w-0 max-w-full rounded-md border bg-white p-2 text-sm'
const name=(id:string)=>id.replace(/_/g,' ')
const decimal=(n:string)=>/^\d+(?:[.,]\d{1,2})?$/.test(n.trim())?Number(n.replace(',','.')):NaN
const money=(n:number)=>fmtEUR(euros(cents(n)))

export function SpendingPlan({plan,today,disabled,onSave,onAccounts}:Props) {
  const tomorrow=shift(today,1)
  const min=tomorrow>plan.anchor?tomorrow:plan.anchor
  const max=shift(today,90)
  const [start,setStart]=useState(min)
  const [account,setAccount]=useState<CashKey>('personal')
  const [savingsAccount,setDestination]=useState('')
  const [savings,setSavings]=useState('0')
  const [invest,setInvest]=useState('0')
  const [reserve,setReserve]=useState(String(Math.max(0,plan.settings.guardrailFloor)))
  const [draft,setDraft]=useState<Record<string,string>>({})
  const [preview,setPreview]=useState<Preview>()
  const [undo,setUndo]=useState<{before:Plan;after:Plan}>()
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const valid=isIsoDate(start)&&start>=min&&start<=max
  const end=valid?shift(iso(addMonths(new Date(start),3)),-1):''
  const options=useMemo(()=>!end?[]:plan.planned.filter(p=>p.account===account&&optionalRule(p)&&
    expandPlanned(p,new Date(start),new Date(end),plan.settings).length>0),[account,plan,start,end])
  const destinations=Object.keys(plan.accounts).filter(a=>!isCoreRequiredAccount(a))
  const locked=disabled||busy
  const stale=preview&&!sameJSON(preview.before,plan)
  const canUndo=undo&&sameJSON(undo.after,plan)
  function reset(){
    setPreview(undefined);setError('');setNotice('')
  }
  function review(){
    reset()
    try {
      if(!valid) throw Error('Choose a start date within the next 90 days and after the opening balance is available.')
      const limits=Object.fromEntries(options.filter(p=>draft[p.id]!==undefined&&decimal(draft[p.id])!==p.amount)
        .map(p=>[p.id,decimal(draft[p.id])]))
      const proposal={account,start,limits,savingsAccount,savings:decimal(savings),invest:decimal(invest),reserve:decimal(reserve)}
      const result=rebalance(plan,today,proposal,options.map(p=>p.id))
      setPreview({before:plan,proposal,result})
    } catch (e) {setError(e instanceof Error?e.message:'Check the amounts and dates.')}
  }
  async function save(reverse=false) {
    if(locked) return
    const next=reverse ? (canUndo?undo.before:undefined) :
      preview&&!stale&&!preview.result.blocked ? preview.result.next : undefined
    if(!next) return
    setBusy(true);setError('')
    try {
      await onSave(next)
      setUndo(reverse?undefined:{before:plan,after:next})
      setPreview(undefined);setDraft({});setSavings('0');setInvest('0')
      setNotice(reverse?'Previous schedule restored.':'Saved to your forecast. Bank transfers and subscriptions remain unchanged.')
    }catch(e){setError(e instanceof Error?e.message:'Unable to verify the saved schedule.')}
    finally{setBusy(false)}
  }
  const data=preview?.result
  return <details id="spending-plan" className="min-w-0 rounded-xl border bg-white text-sm [overflow-wrap:anywhere]">
    <summary className="cursor-pointer p-3 font-semibold">Plan the next 3 months · Wants, savings &amp; investing</summary>
    <div className="min-w-0 space-y-3 border-t p-3">
      <p>Try smaller optional expenses or extra monthly transfers. The original schedule resumes after three months.</p>
      <form noValidate onChange={reset} onSubmit={e=>{e.preventDefault();review()}}>
        <fieldset disabled={busy} className="min-w-0 space-y-3">
          <div className="grid min-w-0 gap-2 sm:grid-cols-3">
            <label className="min-w-0">Pay from
              <select className={field} value={account} onChange={e=>{setAccount(e.target.value as CashKey);setDraft({})}}>
                {cashKeys.map(k=><option key={k} value={k}>{k==='personal'?'Personal':'Shared'}</option>)}
              </select>
            </label>
            <label className="min-w-0">Start on
              <input className={field} type="date" min={min} max={max} value={start} onChange={e=>{setStart(e.target.value);setDraft({})}}/>
            </label>
            <label className="min-w-0">Keep in this account (€)
              <input className={field} inputMode="decimal" value={reserve} onChange={e=>setReserve(e.target.value)}/>
            </label>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <h3 className="font-semibold">Recurring wants</h3>
            {options.length ? <p className="mt-1 text-xs text-slate-600">Set a lower amount per payment or enter 0 to pause it in the forecast. Only reduce subscriptions you can actually cancel or change.</p> :
              <p className="text-xs">No adjustable recurring wants here. Use Planned to check spending classes or schedules with individual exceptions.</p>}
            <div className="mt-1 grid min-w-0 gap-x-4 sm:grid-cols-2">
              {options.map(p=><label key={p.id} className="grid min-w-0 grid-cols-[1fr_6rem] items-center gap-2 border-t py-2">
                <span className="min-w-0 font-medium">{p.label}
                  <span className="block text-xs font-normal text-slate-600">{money(p.amount)} · {recurrenceSummary(p)}</span>
                </span>
                <input aria-label={p.label+' per payment (€)'} className={field+' text-right'} inputMode="decimal"
                  value={draft[p.id]??p.amount} onChange={e=>setDraft({...draft,[p.id]:e.target.value})}/>
              </label>)}
            </div>
          </div>
          <div className="grid min-w-0 gap-2 sm:grid-cols-3">
            <label className="min-w-0">Extra savings per month (€)
              <input inputMode="decimal" className={field} value={savings} onChange={e=>setSavings(e.target.value)}/>
            </label>
            <label className="min-w-0">Save to
              <select className={field} value={savingsAccount} onChange={e=>setDestination(e.target.value)}>
                <option value="">Choose account</option>
                {destinations.map(a=><option value={a} key={a}>{name(a)}</option>)}
              </select>
            </label>
            <label className="min-w-0">Extra investment per month (€)
              <input inputMode="decimal" className={field} value={invest} onChange={e=>setInvest(e.target.value)}/>
            </label>
          </div>
          {!destinations.length&&<button type="button" className="text-teal-900 underline" onClick={onAccounts}>Set up a savings account in Editor</button>}
          <p className="text-xs text-slate-600">Uses your saved schedule and opening balances. Check recent payments and missing bills. Leave enough for same-day payments.</p>
          <Button type="submit" disabled={locked}>Preview 3 months</Button>
        </fieldset>
      </form>
      {stale?<p role="alert">Your plan changed. Preview again before saving.</p>:data&&preview&&
        <section aria-label="Spending plan preview" className="space-y-2 rounded-lg border p-3 text-sm">
          <h3 className="font-semibold">Preview · {niceDate(start)} – {niceDate(data.end)}</h3>
          {options.filter(p=>Object.prototype.hasOwnProperty.call(preview.proposal.limits,p.id)).map(p=>
            <p key={p.id}>{p.label} · {money(p.amount)} → {money(preview.proposal.limits[p.id])} per payment</p>)}
          <p>Projected spending reduction <b>{money(data.freed)}</b></p>
          {(preview.proposal.savings>0||preview.proposal.invest>0)&&<>
            <p>Transfers from {account} on {data.dates.map(niceDate).join(', ')}</p>
            {preview.proposal.savings>0&&<p>To {name(savingsAccount)} · {money(preview.proposal.savings)} each · <b>{money(3*preview.proposal.savings)}</b> total</p>}
            {preview.proposal.invest>0&&<p>To investments · {money(preview.proposal.invest)} each · <b>{money(3*preview.proposal.invest)}</b> total</p>}
          </>}
          <p className="border-t pt-2 font-semibold">Lowest daily balances through {niceDate(data.until)}</p>
          <p className="text-xs text-slate-600">Includes the lead-up and 31 days after the changes end. Salary uses the scheduled pay dates, which can move.</p>
          <div className="grid min-w-0 gap-2 sm:grid-cols-2">
            {data.accounts.map(({account:key,before,after})=><div key={key} className={'rounded-lg p-2 '+(after.cautiousLow<0?'bg-orange-50':'bg-slate-50')}>
              <b className="capitalize">{key}</b>
              <p>Current forecast {money(before.amount)} · {niceDate(before.date)}</p>
              <p>Proposed <b>{money(after.amount)}</b> · {niceDate(after.date)}</p>
              {after.amount<0&&<p className="text-xs font-medium text-red-800">Projected overdraft</p>}
              {after.unconfirmed>0&&<div className="mt-2 border-t pt-2 text-xs">
                <p className="font-medium">If {money(after.unconfirmed)} in pending income never arrives</p>
                <p>Current forecast {money(before.cautiousLow)} · {niceDate(before.cautiousDate)}</p>
                <p>Proposed {money(after.cautiousLow)} · {niceDate(after.cautiousDate)}</p>
              </div>}
            </div>)}
          </div>
          {data.clearingRisk&&<p role="alert" className="font-medium text-red-800">
            On {niceDate(data.clearingRisk.date)}, {account} could fall {money(data.clearingRisk.gap)} below your minimum if payments go out before income arrives. Choose a later start or reduce the transfers.
          </p>}
          {data.blocked&&!data.clearingRisk&&<p role="alert" className="font-medium text-red-800">Excluding pending income, {account} falls {money(data.guard.cautiousGap)} below your {money(data.guard.floor)} minimum between {niceDate(start)} and {niceDate(data.until)}. Try a later start or set both extras to zero to preview the cuts alone.</p>}
          <p className="text-xs text-slate-600">Saving changes only your forecast. You control any actual transfers, investments or cancellations.</p>
          <Button disabled={locked||data.blocked} onClick={()=>save()}>Save to forecast</Button>
        </section>}
      {error&&<p role="alert" className="text-red-800">{error}</p>}
      {notice&&<p role="status">{notice}</p>}
      {canUndo&&<Button variant="outline" disabled={locked} onClick={()=>save(true)}>Undo forecast changes</Button>}
    </div>
  </details>
}
