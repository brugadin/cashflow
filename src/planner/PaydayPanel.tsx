import {GoalOutlook} from './GoalOutlook'
import type {Goal} from '@/lib/goals'
import { atRecentPace, suggestion } from './scenario'
import { Scenarios } from './Scenarios'
import React, { useMemo, useState } from 'react'
import { type Plan } from './changes'
import { fmtEUR } from './model'
import { niceDate, paydaySummary, shift } from './payday'

type Props={plan:Plan;today:string;goals:Goal[];onGoals:()=>void;onPlanned:()=>void;onAccounts:()=>void;custom:string;onDate:(value:string)=>void}
export function Payday({plan:original,today,goals,onGoals,onPlanned,onAccounts,custom,onDate:setCustom}:Props) {
  const [request,setRequest]=useState<{key:string;id:number}>()
  function showPreview(key:string){
    setRequest(prev=>({key,id:(prev?.id??0)+1}))
    requestAnimationFrame(()=>document.querySelector('#payment-preview')?.scrollIntoView?.({block:'center'}))
  }
  const [reserve,setReserve]=useState(String(Math.max(0,original.settings.guardrailFloor)))
  const valid=reserve.trim()!=='' && Number.isFinite(+reserve) && +reserve>=0 && +reserve<=1e9
  const minimum=valid?Number(reserve):0
  const summary=useMemo(()=>paydaySummary(original,today,custom,minimum),[original,today,custom,minimum])
  const {start,end,payday,accounts,viewPlan:plan}=summary
  const pace=useMemo(()=>accounts.map(a=>atRecentPace(plan,summary.projection,a.account,minimum)),[plan,summary,minimum])
  const moves=useMemo(()=>accounts.map(a=>a.cautiousGap?suggestion(plan,start,end,a.account,minimum):undefined),[summary,plan])
  const empty=!plan.oneOffs.length&&!plan.planned.some(p=>p.active)&&!plan.budgetActuals.length
  const invalidDate=!!custom && custom!==payday
  return <section aria-label="Cash until payday" className="min-w-0 space-y-3 [overflow-wrap:anywhere] rounded-xl border border-slate-200 bg-white p-3 sm:p-5 text-slate-900">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="text-xl font-semibold">{payday?'How much can I spend until payday?':'How much can I spend in the next 30 days?'}</h2>
      <p className="text-sm text-slate-600">{niceDate(start)} – {niceDate(end)} · {summary.source}</p></div>
      <div className="flex min-w-0 flex-wrap gap-2 text-xs">
        <label className="grid gap-1">Next payday<input className="min-w-0 rounded border p-1.5" type="date" min={shift(start,1)} max={shift(start,366)}
          value={custom||payday||''} onChange={e=>setCustom(e.target.value)}/></label>
        <label className="grid gap-1">Reserve per account (€)<input type="number" step="0.01" min="0" max="1000000000"
          className="w-32 max-w-full rounded border p-1.5" value={reserve} onChange={e=>setReserve(e.target.value)}/></label>
        {custom&&<button className="text-teal-800 underline" onClick={()=>setCustom('')}>Reset date</button>}
      </div>
    </div>
    {(!valid||invalidDate)?<p role="alert">Use a nonnegative reserve and a payday within the next year.</p>:<>
      {original!==plan&&<p className="text-sm text-amber-900">Preview only. The next salary moves from {niceDate(summary.suggested!)} to {niceDate(payday!)} in this panel. The saved schedule and chart keep their original dates.</p>}
      {empty&&<div className="rounded-lg bg-slate-50 p-3 text-sm">Your plan has no payments yet. <button className="font-semibold underline" onClick={onAccounts}>Check opening balances</button> and <button className="font-semibold underline" onClick={onPlanned}>add income and bills</button> to estimate spending room.</div>}
      {plan.anchor>today&&<p className="text-sm text-amber-900">Starts with your future opening balance on {niceDate(plan.anchor)}. Today is outside this plan.</p>}
      <div className="grid min-w-0 gap-3 md:grid-cols-2">{accounts.map((a,i)=>{const move=moves[i];return (
        <article className={'min-w-0 rounded-xl p-4 [overflow-wrap:anywhere] '+(a.cautiousGap?'bg-orange-50':'bg-teal-50')} key={a.account}>
          <div className="flex flex-wrap items-baseline justify-between gap-1"><h3 className="font-semibold capitalize">{a.account}</h3>
            <span className="text-xs">Reserve {fmtEUR(a.floor)}</span></div>
          <div className="mt-1 flex flex-wrap items-baseline gap-2"><strong className="text-3xl tracking-tight tabular-nums">{empty?'—':fmtEUR(a.available)}</strong>
            <span className="text-sm">extra spending room</span></div>
          {a.gap>0&&<p className="font-semibold text-red-800">
            {a.floor===0?'Projected shortfall':'Projected gap to reserve'} · {fmtEUR(a.gap)}
          </p>}
          <p className="mt-3 text-sm">Lowest close <b>{fmtEUR(a.amount)}</b> on {niceDate(a.date)}</p>
          {a.firstBelow&&<p className="text-sm">{a.floor===0?'First below zero':'First below reserve'} on {niceDate(a.firstBelow)} · {fmtEUR(a.firstClose!)}</p>}

          {a.firstNegative&&a.firstNegative!==a.firstBelow&&<p className="text-sm">First negative on {niceDate(a.firstNegative)}</p>}
          {!!a.drivers.length&&<p className="mt-2 text-xs font-semibold">{a.firstUncovered?'Payments behind the first dip':'Payments leading to the low'}</p>}
          {a.drivers.map(t=><div key={t.id} className="mt-1 flex flex-wrap justify-between gap-1 text-sm">
            <span>{niceDate(t.date)} · {t.label}</span><b>−{fmtEUR(t.amount)}</b></div>)}
          {!a.drivers.length&&<p className="text-sm">{a.gap?'Check the opening balance.':'No outgoing payments through this low.'}</p>}
          {a.unconfirmed>0&&<div className="mt-3 space-y-1 rounded-lg bg-white/80 p-3 text-sm">
            <p>{a.pending.length===1
              ?<>If the {fmtEUR(a.unconfirmed)} expected on {niceDate(a.pending[0].date)} doesn’t arrive</>
              :<>If the {fmtEUR(a.unconfirmed)} in pending income doesn’t arrive</>}, the lowest close would be <b>{fmtEUR(a.cautiousLow)}</b> on {niceDate(a.cautiousDate)}.</p>
            {a.floor>0&&a.cautiousLow<a.floor&&<p>Gap to reserve in that case · {fmtEUR(a.floor-a.cautiousLow)}</p>}
            {a.firstUncovered&&a.firstUncovered!==a.firstBelow&&<p>First at risk on {niceDate(a.firstUncovered)} in that case.</p>}
            <details className="text-xs"><summary className="cursor-pointer">Income excluded from spending room</summary>
              {a.pending.map(t=><p key={t.id} className="mt-1">{niceDate(t.date)} · {t.label} · {fmtEUR(t.amount)}</p>)}
            </details>
          </div>}
          {a.openingGap&&a.cautiousOpening<a.cautiousLow&&<p className="mt-2 text-sm">Opening balance {a.unconfirmed>0?'excluding pending income ':''}· {fmtEUR(a.cautiousOpening)}. Check it before spending.</p>}
          {a.account==='personal'&&a.amount<0&&<p className="mt-1 text-xs">{a.amount<plan.settings.overdraftLimit?'Beyond the overdraft limit by ':'Remaining overdraft headroom at the low '}
            {fmtEUR(Math.abs(a.amount-plan.settings.overdraftLimit))}</p>}
          {move&&<div className="mt-3 space-y-1 rounded-lg bg-white/80 p-3 text-sm">
            <h4 className="font-semibold">What could I change?</h4>
            <p>Moving {move.tx.label} ({fmtEUR(move.tx.amount)}) to {niceDate(move.date)} would lift this low to <b>{fmtEUR(move.after.amount)}</b>. {move.tx.to?.replace(/_/g,' ')} would receive it later.</p>
            {move.after.cautiousGap>0&&<p>Remaining gap{move.after.unconfirmed>0?' without pending income':''} · {fmtEUR(move.after.cautiousGap)}</p>}
            {move.reduction&&<p>Or reduce this transfer by {fmtEUR(move.reduction)}. That leaves {fmtEUR(move.reduction)} less in {move.tx.to?.replace(/_/g,' ')}.</p>}
            {move.later.amount<minimum&&<p>Through {niceDate(shift(end,8))}, the revised low is {fmtEUR(move.later.amount)}.</p>}
            <button type="button" className="font-semibold text-teal-900 underline" onClick={()=>showPreview(move.key)}>Preview the move</button>
          </div>}
          {!move&&a.cautiousGap>0&&<button className="mt-2 text-sm font-semibold underline" onClick={a.openingGap?onAccounts:onPlanned}>
            {a.openingGap?'Check balances':'Review upcoming payments'}
          </button>}
          <p className={'mt-2 text-xs '+(a.stale?'font-semibold text-amber-900':'text-slate-600')}>
            {a.stale?'Update balances before relying on this estimate. ':''}Opening date {niceDate(plan.anchor)} · {a.last?'Last posting '+niceDate(a.last):'No bank history'}</p>
          {a.stale&&!a.openingGap&&<button className="text-sm font-semibold underline" onClick={onAccounts}>Check opening balances</button>}
        </article>)})}</div>
      <GoalOutlook plan={plan} goals={goals} start={start} end={end} onGoals={onGoals}/>
      <p className="text-xs text-slate-600">Spending room uses the lower of opening cash and daily closes, after listed payments and your reserve. It excludes borrowing and pending income. Check same-day clearing order. Date and reserve adjustments apply to this view only.</p>
      <details className="text-sm"><summary className="cursor-pointer font-semibold">What if I spend at my recent pace?</summary>
        {accounts.map(({account},i)=>{const p=pace[i];return <p key={account} className="mt-2"><b className="capitalize">{account}</b> · {p?<>Low {fmtEUR(p.low.amount)} on {niceDate(p.low.date)}. Estimated {fmtEUR(p.estimate)} replaces {fmtEUR(p.replaced)} in allowances, based on {p.months} full prior month(s).</>:"Need recent bank history with a full month of identifiable variable spending."}</p>})}
        <p className="mt-1 text-xs">Spreads groceries, wants and tagged retail evenly across days. One-off commitments stay in the plan. Check for gaps in imports.</p></details>
      <Scenarios key={request?.id??0} proposed={request?.key} plan={plan} start={start} end={end} floor={minimum}/>
      <details className="text-sm">
        <summary className="cursor-pointer font-semibold">Daily balances through {niceDate(end)}</summary>
        <div className="max-h-72 overflow-y-auto"><table className="w-full table-fixed text-right text-xs tabular-nums"><thead><tr><th className="text-left">Date</th><th>Personal</th><th>Shared</th></tr></thead>
          <tbody>{summary.projection.days.map(d=><tr key={d.date} className="border-t"><td className="py-2 text-left">{niceDate(d.date)}</td>
            {accounts.map(({account})=><td key={account} className={d[account]<minimum?'font-bold text-red-800':''}>{fmtEUR(d[account]??0)}</td>)}</tr>)}</tbody>
        </table></div>
      </details>
      <button className="text-sm font-semibold text-teal-900 underline" onClick={onPlanned}>Review and reconcile planned payments</button>
    </>}
  </section>
}
